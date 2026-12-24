import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const productionOrigin = "https://glacier-beta-coral.vercel.app";
const allowedRoots = [
  "imvbox.com",
  "filimo.com",
  "namava.ir",
  "owrang.org",
  "modos.github.io",
  "raw.githubusercontent.com",
  "github.com",
];

function allowedOrigin(origin: string) {
  try {
    const host = new URL(origin).hostname;
    return host === "glacier-beta-coral.vercel.app"
      || (host.startsWith("glacier-") && host.endsWith(".vercel.app"))
      || host === "localhost"
      || host === "127.0.0.1";
  } catch {
    return false;
  }
}

function allowedSourceUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid public website URL.");
  }
  if (url.protocol !== "https:") throw new Error("Only HTTPS source URLs are supported.");
  if (url.username || url.password) throw new Error("URLs containing credentials are not allowed.");
  const hostname = url.hostname.toLowerCase();
  if (!allowedRoots.some((root) => hostname === root || hostname.endsWith("." + root))) {
    throw new Error("For now, URL imports are limited to IMVBox, Filimo, Namava, Owrang, GitHub-hosted datasets, and their public files.");
  }
  return url;
}

async function requireGlacierAdmin(authorization: string) {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !anonKey) throw new Error("The AI data-import function is not configured.");

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) throw new Error("Please sign in with a Glacier administrator account.");

  const { data: isAdmin, error: adminError } = await client.rpc("is_glacier_admin");
  if (adminError || isAdmin !== true) throw new Error("Only a Glacier administrator can fetch external data.");
}

async function fetchPublicSource(startUrl: URL) {
  let current = startUrl;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    allowedSourceUrl(current.toString());
    const response = await fetch(current, {
      redirect: "manual",
      headers: {
        "Accept": "text/html,application/json,text/csv,text/plain;q=0.9,*/*;q=0.5",
        "User-Agent": "Glacier-University-Research/1.0 (+https://glacier-beta-coral.vercel.app)",
      },
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("The source redirected without a destination.");
      current = allowedSourceUrl(new URL(location, current).toString());
      continue;
    }
    if (!response.ok) throw new Error("The source website returned HTTP " + response.status + ".");
    const contentLength = Number(response.headers.get("content-length") ?? 0);
    if (contentLength > 2 * 1024 * 1024) throw new Error("The source is larger than the 2 MB import limit.");

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > 2 * 1024 * 1024) throw new Error("The source is larger than the 2 MB import limit.");
    const text = new TextDecoder("utf-8").decode(bytes);
    return {
      url: current.toString(),
      contentType: (response.headers.get("content-type") ?? "").toLowerCase(),
      text,
    };
  }
  throw new Error("The source redirected too many times.");
}

function attribute(tag: string, name: string) {
  const expression = new RegExp("\\\\b" + name + "\\\\s*=\\\\s*([\\\"'])(.*?)\\\\1", "i");
  return tag.match(expression)?.[2]?.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() ?? "";
}

function plainText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\\s+/g, " ").trim().slice(0, 10000);
}

function collectJsonLd(value: unknown, output: Record<string, unknown>[]) {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLd(item, output);
    return;
  }
  if (!value || typeof value !== "object") return;
  const item = value as Record<string, unknown>;
  output.push(item);
  if (item["@graph"]) collectJsonLd(item["@graph"], output);
  if (item.mainEntity) collectJsonLd(item.mainEntity, output);
  if (item.itemListElement) collectJsonLd(item.itemListElement, output);
}

function nameOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(nameOf).filter(Boolean).join(", ");
  if (value && typeof value === "object") {
    const item = value as Record<string, unknown>;
    return typeof item.name === "string" ? item.name : "";
  }
  return "";
}

function extractHtmlRecord(html: string, sourceUrl: string) {
  const meta: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\\b[^>]*>/gi)) {
    const tag = match[0];
    const key = (attribute(tag, "property") || attribute(tag, "name") || attribute(tag, "itemprop")).toLowerCase();
    const value = attribute(tag, "content");
    if (key && value && !meta[key]) meta[key] = plainText(value);
  }

  const titleTag = html.match(/<title\\b[^>]*>([\\s\\S]*?)<\\/title>/i)?.[1] ?? "";
  const canonicalTag = html.match(/<link\\b[^>]*rel\\s*=\\s*["']canonical["'][^>]*>/i)?.[0] ?? "";
  const canonical = attribute(canonicalTag, "href");
  const title = meta["og:title"] || meta["twitter:title"] || plainText(titleTag);
  const description = meta["og:description"] || meta["twitter:description"] || meta.description || "";
  const language = html.match(/<html\\b[^>]*\\blang\\s*=\\s*["']([^"']+)/i)?.[1]?.toLowerCase() ?? "";
  const jsonLdNodes: Record<string, unknown>[] = [];

  for (const match of html.matchAll(/<script\\b[^>]*type\\s*=\\s*["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi)) {
    try {
      collectJsonLd(JSON.parse(match[1]) as unknown, jsonLdNodes);
    } catch {
      // Ignore malformed structured-data blocks and continue with page metadata.
    }
  }

  const candidate = jsonLdNodes.find((item) => {
    const types = Array.isArray(item["@type"]) ? item["@type"] : [item["@type"]];
    return types.some((type) => ["Movie", "TVSeries", "TVEpisode", "CreativeWork", "Person"].includes(String(type)));
  }) ?? jsonLdNodes.find((item) => typeof item.name === "string");
  const record = candidate ?? {};
  const name = plainText(String(record.name ?? title));
  const summary = plainText(String(record.description ?? description));
  const genreValue = record.genre;
  const genre = Array.isArray(genreValue) ? genreValue.map(String).join(", ") : plainText(String(genreValue ?? ""));
  const date = plainText(String(record.datePublished ?? record.dateCreated ?? ""));
  const actor = nameOf(record.actor ?? record.performer);
  const director = nameOf(record.director);
  const alternateName = nameOf(record.alternateName);
  const textForLanguage = name + " " + summary;
  const inferredLanguage = language.startsWith("fa") || /[\\u0600-\\u06ff]/.test(textForLanguage) ? "fa" : "en";

  if (!name && !summary) throw new Error("This page did not expose a title, description, or supported structured metadata.");
  return {
    titleEnglish: inferredLanguage === "en" ? name : alternateName,
    titlePersian: inferredLanguage === "fa" ? name : "",
    title,
    description: summary,
    year: date.match(/(?:18|19|20|21)\\d{2}/)?.[0] ?? "",
    genre,
    director,
    cast: actor,
    language: inferredLanguage,
    sourceUrl: canonical ? new URL(canonical, sourceUrl).toString() : sourceUrl,
    externalId: sourceUrl,
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const corsOrigin = allowedOrigin(origin) ? origin : productionOrigin;
  const headers = {
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };

  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  if (!allowedOrigin(origin)) return Response.json({ error: "Origin not allowed" }, { status: 403, headers });

  try {
    const authorization = req.headers.get("authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) throw new Error("Please sign in as a Glacier administrator.");
    await requireGlacierAdmin(authorization);

    const body = await req.json();
    const urlValue = typeof body?.url === "string" ? body.url.trim() : "";
    if (!urlValue || urlValue.length > 1500) throw new Error("Enter a public source URL.");
    const fetched = await fetchPublicSource(allowedSourceUrl(urlValue));
    const looksJson = fetched.contentType.includes("json") || /\\.json(?:\\?|$)/i.test(fetched.url);
    const looksCsv = fetched.contentType.includes("csv") || /\\.(?:csv|tsv)(?:\\?|$)/i.test(fetched.url);

    if (looksJson) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(fetched.text) as unknown;
      } catch {
        throw new Error("The source advertised JSON but returned invalid JSON.");
      }
      const records = Array.isArray(parsed)
        ? parsed.slice(0, 2000)
        : parsed && typeof parsed === "object"
          ? (() => {
              const item = parsed as Record<string, unknown>;
              const nested = item.results ?? item.data ?? item.items ?? item.records ?? item.movies ?? item.titles;
              return Array.isArray(nested) ? nested.slice(0, 2000) : [parsed];
            })()
          : [];
      if (records.length === 0) throw new Error("The JSON source did not contain any records.");
      return Response.json({ type: "json", url: fetched.url, records }, { headers });
    }

    if (looksCsv) {
      return Response.json({ type: "csv", url: fetched.url, text: fetched.text.slice(0, 2 * 1024 * 1024) }, { headers });
    }

    if (fetched.contentType.includes("html") || /<html|<head|<body/i.test(fetched.text)) {
      const record = extractHtmlRecord(fetched.text, fetched.url);
      return Response.json({ type: "html", url: fetched.url, record }, { headers });
    }

    return Response.json({ type: "text", url: fetched.url, text: fetched.text.slice(0, 30000) }, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The source could not be fetched.";
    const status = /sign in|administrator/i.test(message) ? 403 : 400;
    console.error("Glacier AI data import failed:", message);
    return Response.json({ error: message }, { status, headers });
  }
});
