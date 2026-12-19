import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const productionOrigin = "https://glacier-beta-coral.vercel.app";
const WIKIPEDIA_USER_AGENT = "GlacierMovieDetective/1.0 (https://glacier-beta-coral.vercel.app/)";

type CatalogueTitle = {
  id: string;
  title: string;
  kind: string;
  release_year: number | null;
};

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

async function requireUser(url: string, anonKey: string, authorization: string) {
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error("Authentication required. Please sign in and try again.");
  }
  return { client, user: data.user };
}

function normalizeWikiTitle(value: string) {
  return value
    .replace(/\s*\([^)]*\)\s*$/, "")
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

async function wikipediaRequest(url: URL) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": WIKIPEDIA_USER_AGENT,
      "Accept": "application/json",
    },
  });
  if (!response.ok) {
    if (response.status === 429 || response.status === 503) {
      const retryAfter = response.headers.get("retry-after");
      throw new Error("Wikipedia is temporarily rate-limiting imports" + (retryAfter ? ". Retry after " + retryAfter + " seconds" : "") + ".");
    }
    throw new Error("Wikipedia returned HTTP " + response.status + ".");
  }
  const payload = await response.json();
  if (payload?.error) throw new Error("Wikipedia could not complete this title lookup.");
  return payload;
}

function wikipediaTypeMatches(kind: string, pageTitle: string, extract: string) {
  const descriptor = pageTitle.match(/\(([^()]*)\)\s*$/)?.[1]?.toLowerCase() ?? ""
  const isSeries = /series|television|tv|miniseries/.test(kind.toLowerCase())
  if (descriptor) {
    return isSeries
      ? /series|television|tv|miniseries/.test(descriptor)
      : /film|movie/.test(descriptor)
  }
  const opening = extract.slice(0, 900).toLowerCase()
  return isSeries
    ? /television series|tv series|miniseries|web series/.test(opening)
    : /\bfilm\b|\bmovie\b/.test(opening)
}

async function findWikipediaSynopsis(title: CatalogueTitle) {
  const normalizedTitle = normalizeWikiTitle(title.title);
  if (!normalizedTitle) return { found: false as const, reason: "The catalogue title is empty." };

  const searchUrl = new URL("https://en.wikipedia.org/w/api.php");
  searchUrl.search = new URLSearchParams({
    action: "query",
    list: "search",
    srsearch: 'intitle:"' + title.title.replace(/"/g, "") + '"',
    srnamespace: "0",
    srlimit: "8",
    format: "json",
    formatversion: "2",
  }).toString();

  const searchPayload = await wikipediaRequest(searchUrl);
  const hits = Array.isArray(searchPayload?.query?.search) ? searchPayload.query.search : [];
  const exactHits = hits.filter((hit: { title?: string }) =>
    typeof hit.title === "string"
    && normalizeWikiTitle(hit.title) === normalizedTitle
  );

  if (!exactHits.length) {
    return { found: false as const, reason: "No exact Wikipedia article title was found." };
  }

  const pageIds = exactHits
    .map((hit: { pageid?: number }) => hit.pageid)
    .filter((id: unknown): id is number => typeof id === "number");
  if (!pageIds.length) {
    return { found: false as const, reason: "Wikipedia did not return a readable article page." };
  }

  const extractUrl = new URL("https://en.wikipedia.org/w/api.php");
  extractUrl.search = new URLSearchParams({
    action: "query",
    prop: "extracts",
    pageids: pageIds.join("|"),
    exsentences: "10",
    explaintext: "1",
    exsectionformat: "plain",
    format: "json",
    formatversion: "2",
  }).toString();

  const extractPayload = await wikipediaRequest(extractUrl);
  const pages = Array.isArray(extractPayload?.query?.pages) ? extractPayload.query.pages : [];
  const candidates = pages
    .filter((page: { title?: string; extract?: string }) =>
      typeof page.title === "string"
      && normalizeWikiTitle(page.title) === normalizedTitle
      && typeof page.extract === "string"
      && page.extract.trim().length >= 80
      && wikipediaTypeMatches(title.kind, page.title, page.extract)
    )
    .map((page: { title: string; extract: string; pageid: number }) => {
      const prefix = page.extract.slice(0, 1200);
      const yearPattern = title.release_year === null ? null : new RegExp("\\b" + title.release_year + "\\b");
      const yearVerified = yearPattern !== null
        && (page.title.includes(String(title.release_year))
          || yearPattern.test(prefix));
      return {
        pageTitle: page.title,
        pageId: page.pageid,
        extract: page.extract.trim().slice(0, 6000),
        yearVerified,
      };
    });

  if (!candidates.length) {
    return { found: false as const, reason: "An exact article was found, but it did not provide a usable text extract." };
  }

  candidates.sort((a: { yearVerified: boolean }, b: { yearVerified: boolean }) =>
    Number(b.yearVerified) - Number(a.yearVerified)
  );
  const best = candidates[0];
  return {
    found: true as const,
    pageTitle: best.pageTitle,
    summary: best.extract,
    pageUrl: "https://en.wikipedia.org/?curid=" + best.pageId,
    yearVerified: best.yearVerified,
  };
}

async function importWikipediaBatch(adminClient: ReturnType<typeof createClient>, limitInput: unknown) {
  const requestedLimit = Number.isFinite(Number(limitInput)) ? Number(limitInput) : 4;
  const batchLimit = Math.max(1, Math.min(4, Math.floor(requestedLimit)));

  const { data: titleRows, error: titleError } = await adminClient
    .from("titles")
    .select("id,title,kind,release_year")
    .order("title", { ascending: true })
    .limit(1000);
  if (titleError) throw titleError;

  const titles = (titleRows ?? []) as CatalogueTitle[];
  if (!titles.length) {
    return { checked: 0, imported: 0, autoApproved: 0, needsReview: 0, notFound: 0, remaining: 0, failures: [] };
  }

  const ids = titles.map((title) => title.id);
  const { data: priorRows, error: priorError } = await adminClient
    .from("title_dna")
    .select("title_id,source_url,source_attempted_at")
    .in("title_id", ids);
  if (priorError) throw priorError;

  const priorById = new Map((priorRows ?? []).map((row: {
    title_id: string;
    source_url: string | null;
    source_attempted_at: string | null;
  }) => [row.title_id, row]));

  const retryBefore = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const candidates = titles.filter((title) => {
    const prior = priorById.get(title.id);
    if (prior?.source_url) return false;
    if (!prior?.source_attempted_at) return true;
    return Date.parse(prior.source_attempted_at) < retryBefore;
  });

  const batch = candidates.slice(0, batchLimit);
  const importedAt = new Date().toISOString();
  let imported = 0;
  let autoApproved = 0;
  let needsReview = 0;
  let notFound = 0;
  let processed = 0;
  const failures: Array<{ title: string; error: string }> = [];

  for (const title of batch) {
    try {
      const source = await findWikipediaSynopsis(title);
      if (source.found) {
        const payload: Record<string, unknown> = {
          title_id: title.id,
          source_summary_en: source.summary,
          source_page_title: source.pageTitle,
          source_url: source.pageUrl,
          source_provider: "Wikipedia (CC BY-SA)",
          source_retrieved_at: importedAt,
          source_attempted_at: importedAt,
          source_error: source.yearVerified ? null : "Exact title matched, but the catalogue release year could not be verified. Please review before publishing.",
        };
        if (source.yearVerified) {
          payload.status = "approved";
          payload.reviewed_at = importedAt;
          payload.reviewed_by = null;
        }
        const { error: saveError } = await adminClient
          .from("title_dna")
          .upsert(payload, { onConflict: "title_id" });
        if (saveError) throw saveError;
        processed += 1;
        imported += 1;
        if (source.yearVerified) autoApproved += 1;
        else needsReview += 1;
      } else {
        const { error: saveError } = await adminClient
          .from("title_dna")
          .upsert({
            title_id: title.id,
            source_attempted_at: importedAt,
            source_error: source.reason,
          }, { onConflict: "title_id" });
        if (saveError) throw saveError;
        processed += 1;
        notFound += 1;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "The Wikipedia lookup failed.";
      failures.push({ title: title.title, error: message });
      if (/rate-limit|HTTP 429|HTTP 503/i.test(message)) break;
    }
  }

  return {
    checked: processed,
    imported,
    autoApproved,
    needsReview,
    notFound,
    remaining: Math.max(0, candidates.length - processed),
    failures,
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
  if (req.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  }
  if (!allowedOrigin(origin)) {
    return Response.json({ error: "Origin not allowed" }, { status: 403, headers });
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");

  if (!url || !serviceKey || !anonKey) {
    return Response.json({ error: "The Experience database function is not configured." }, { status: 500, headers });
  }

  try {
    const authorization = req.headers.get("authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) {
      return Response.json({ error: "Please sign in to use the Movie Detective." }, { status: 401, headers });
    }

    const { client: userClient } = await requireUser(url, anonKey, authorization);
    const adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json();

    if (body?.action === "import-wikipedia") {
      const { data: isAdmin, error: adminError } = await userClient.rpc("is_glacier_admin");
      if (adminError || isAdmin !== true) {
        return Response.json({ error: "Only a Glacier administrator can import catalogue sources." }, { status: 403, headers });
      }
      const result = await importWikipediaBatch(adminClient, body?.limit);
      return Response.json(result, { headers });
    }

    if (body?.action !== "detect") {
      return Response.json({ error: "Unknown Movie Detective action." }, { status: 400, headers });
    }

    const description = typeof body?.description === "string" ? body.description.trim() : "";
    if (description.length < 8) {
      return Response.json({ error: "Add a few details about the movie you remember." }, { status: 400, headers });
    }
    if (description.length > 700) {
      return Response.json({ error: "Keep the description under 700 characters so the Detective can focus on the clues." }, { status: 400, headers });
    }

    const { data: allowed, error: limitError } = await userClient.rpc("consume_experience_detective_search");
    if (limitError) throw limitError;
    if (allowed !== true) {
      return Response.json({ error: "You've reached today's Detective search limit. Please try again tomorrow." }, { status: 429, headers });
    }

    const { data: matches, error: matchError } = await adminClient.rpc("match_title_dna_text", {
      p_query_text: description,
      p_match_count: 8,
    });
    if (matchError) throw matchError;

    return Response.json({
      matches: matches ?? [],
      searchedCatalogueOnly: true,
      matchingMode: "postgres-full-text",
    }, { headers });
  } catch (error) {
    console.error("Glacier Movie Detective request failed:", error);
    return Response.json({
      error: error instanceof Error ? error.message : "The Movie Detective request could not be completed.",
    }, { status: 500, headers });
  }
});
