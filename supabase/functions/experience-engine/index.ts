import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const productionOrigin = "https://glacier-beta-coral.vercel.app";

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
      error: error instanceof Error ? error.message : "The Movie Detective search could not be completed.",
    }, { status: 500, headers });
  }
});
