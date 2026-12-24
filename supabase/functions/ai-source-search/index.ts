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

function tmdbLanguage(language: unknown) {
  return language === "fa" ? "fa-IR" : "en-US";
}

async function requireGlacierAdmin(authorization: string) {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!url || !anonKey) throw new Error("The AI source-search function is not configured.");

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) throw new Error("Please sign in with a Glacier administrator account.");

  const { data: isAdmin, error: adminError } = await client.rpc("is_glacier_admin");
  if (adminError || isAdmin !== true) throw new Error("Only a Glacier administrator can search and import external AI sources.");
}

function requireTmdbConfiguration() {
  if (Deno.env.get("TMDB_USAGE_LICENSE_CONFIRMED") !== "true") {
    throw new Error("TMDB is disabled until its usage licence is confirmed. Enable it only for non-commercial use or after obtaining a commercial licence.");
  }
  if (Deno.env.get("TMDB_ATTRIBUTION_CONFIRMED") !== "true") {
    throw new Error("TMDB is disabled until its approved logo and required notice are present in Glacier's About or Credits section.");
  }
  const token = Deno.env.get("TMDB_API_READ_ACCESS_TOKEN");
  if (!token) throw new Error("TMDB is not configured yet. Add TMDB_API_READ_ACCESS_TOKEN to Supabase Edge Function secrets.");
  return token;
}

async function tmdbRequest(path: string, token: string) {
  const response = await fetch("https://api.themoviedb.org/3/" + path, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("TMDB rejected the API token. Check the server-side TMDB secret.");
    if (response.status === 429) throw new Error("TMDB is rate-limiting requests. Wait briefly and try again.");
    throw new Error("TMDB returned HTTP " + response.status + ".");
  }
  return await response.json();
}

function safeText(value: unknown) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

async function searchTmdb(query: string, language: string, token: string) {
  const params = new URLSearchParams({
    query,
    language: tmdbLanguage(language),
    include_adult: "false",
    page: "1",
  });
  const payload = await tmdbRequest("search/multi?" + params.toString(), token) as {
    results?: Array<{
      id: number;
      media_type?: string;
      title?: string;
      name?: string;
      overview?: string;
      release_date?: string;
      first_air_date?: string;
      original_title?: string;
      original_name?: string;
    }>;
  };

  const results = (payload.results ?? [])
    .filter((item) => item.media_type === "movie" || item.media_type === "tv")
    .slice(0, 8)
    .flatMap((item) => {
      const mediaType = item.media_type as "movie" | "tv";
      const title = safeText(mediaType === "movie" ? item.title : item.name);
      if (!title || !Number.isFinite(item.id)) return [];
      const date = mediaType === "movie" ? item.release_date : item.first_air_date;
      const year = typeof date === "string" && date.length >= 4 ? date.slice(0, 4) : "";
      const overview = safeText(item.overview);
      const formatLabel = mediaType === "movie" ? "Movie" : "TV series";
      return [{
        id: mediaType + ":" + item.id,
        title,
        description: [formatLabel, year, overview].filter(Boolean).join(" · "),
        url: "https://www.themoviedb.org/" + mediaType + "/" + item.id,
      }];
    });

  return results;
}

type TmdbCredits = {
  cast?: Array<{
    name?: string;
    character?: string;
    roles?: Array<{ character?: string }>;
  }>;
  crew?: Array<{
    name?: string;
    job?: string;
    jobs?: Array<{ job?: string }>;
  }>;
};

type TmdbDetails = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  tagline?: string;
  release_date?: string;
  first_air_date?: string;
  last_air_date?: string;
  original_language?: string;
  status?: string;
  runtime?: number;
  episode_run_time?: number[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  genres?: Array<{ name?: string }>;
  production_companies?: Array<{ name?: string }>;
  created_by?: Array<{ name?: string }>;
  seasons?: Array<{ season_number?: number; name?: string }>;
};

type TmdbSeason = {
  episodes?: Array<{
    name?: string;
    episode_number?: number;
    air_date?: string;
    overview?: string;
  }>;
};

function uniqueNames(values: Array<string | undefined>, limit: number) {
  return [...new Set(values.map((value) => safeText(value)).filter(Boolean))].slice(0, limit);
}

async function importTmdb(sourceId: string, language: string, token: string) {
  const match = /^(movie|tv):(\d+)$/.exec(sourceId);
  if (!match) throw new Error("The selected TMDB result has an invalid identifier.");

  const mediaType = match[1] as "movie" | "tv";
  const id = match[2];
  const apiLanguage = tmdbLanguage(language);
  const detailsPath = mediaType + "/" + id + "?" + new URLSearchParams({
    language: apiLanguage,
  }).toString();
  const creditsPath = mediaType === "movie"
    ? "movie/" + id + "/credits?" + new URLSearchParams({ language: apiLanguage }).toString()
    : "tv/" + id + "/aggregate_credits?" + new URLSearchParams({ language: apiLanguage }).toString();

  const [details, credits] = await Promise.all([
    tmdbRequest(detailsPath, token) as Promise<TmdbDetails>,
    tmdbRequest(creditsPath, token) as Promise<TmdbCredits>,
  ]);

  const title = safeText(mediaType === "movie" ? details.title : details.name) || id;
  const date = mediaType === "movie" ? details.release_date : details.first_air_date;
  const lines = [
    "Title: " + title,
    "Format: " + (mediaType === "movie" ? "Movie" : "TV series"),
    details.tagline ? "Tagline: " + safeText(details.tagline) : "",
    details.overview ? "Overview: " + safeText(details.overview) : "",
    details.genres?.length ? "Genres: " + uniqueNames(details.genres.map((item) => item.name), 12).join(", ") : "",
    date ? "First release / air date: " + date : "",
    mediaType === "tv" && details.last_air_date ? "Last air date: " + details.last_air_date : "",
    details.original_language ? "Original language: " + details.original_language : "",
    details.status ? "Status: " + details.status : "",
    mediaType === "movie" && details.runtime ? "Runtime: " + details.runtime + " minutes" : "",
    mediaType === "tv" && details.number_of_seasons ? "Seasons: " + details.number_of_seasons : "",
    mediaType === "tv" && details.number_of_episodes ? "Episodes: " + details.number_of_episodes : "",
    details.production_companies?.length
      ? "Production companies: " + uniqueNames(details.production_companies.map((item) => item.name), 10).join(", ")
      : "",
  ].filter(Boolean);

  const cast = uniqueNames((credits.cast ?? []).map((person) => person.name), 20);
  if (cast.length) lines.push("Cast: " + cast.join("; "));

  if (mediaType === "movie") {
    const directors = uniqueNames((credits.crew ?? [])
      .filter((person) => person.job === "Director")
      .map((person) => person.name), 8);
    if (directors.length) lines.push("Directors: " + directors.join(", "));
  } else {
    const creators = uniqueNames((details.created_by ?? []).map((person) => person.name), 8);
    if (creators.length) lines.push("Creators: " + creators.join(", "));
  }

  if (mediaType === "tv") {
    const seasons = (details.seasons ?? [])
      .filter((season) => typeof season.season_number === "number" && season.season_number > 0)
      .sort((a, b) => (a.season_number ?? 0) - (b.season_number ?? 0))
      .slice(0, 4);
    const seasonResults = await Promise.allSettled(seasons.map((season) => {
      const params = new URLSearchParams({ language: apiLanguage });
      return tmdbRequest("tv/" + id + "/season/" + season.season_number + "?" + params.toString(), token) as Promise<TmdbSeason>;
    }));
    const episodes = seasonResults.flatMap((result, index) => {
      if (result.status !== "fulfilled") return [];
      const seasonNumber = seasons[index].season_number ?? 0;
      return (result.value.episodes ?? [])
        .filter((episode) => safeText(episode.overview).length > 20)
        .map((episode) => ({
          seasonNumber,
          episodeNumber: episode.episode_number ?? 0,
          name: safeText(episode.name) || "Episode",
          airDate: safeText(episode.air_date),
          overview: safeText(episode.overview),
        }));
    }).slice(0, 40);
    for (const episode of episodes) {
      lines.push(
        "S" + String(episode.seasonNumber).padStart(2, "0")
        + "E" + String(episode.episodeNumber).padStart(2, "0")
        + " · " + episode.name
        + (episode.airDate ? " (" + episode.airDate + ")" : "")
        + ": " + episode.overview,
      );
    }
  }

  const sourceUrl = "https://www.themoviedb.org/" + mediaType + "/" + id;
  return {
    content: lines.join("\n\n"),
    source_name: "TMDB",
    source_url: sourceUrl,
    source_license: "TMDB developer API terms — non-commercial use or separately licensed commercial use",
    source_attribution: "Data from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB. TMDB attribution/logo is also required in the application's About or Credits section.",
    source_external_id: mediaType + ":" + id,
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
    if (!authorization.startsWith("Bearer ")) {
      return Response.json({ error: "Please sign in as a Glacier administrator." }, { status: 401, headers });
    }
    await requireGlacierAdmin(authorization);

    const body = await req.json();
    const action = body?.action;
    const language = body?.language === "fa" ? "fa" : "en";
    const token = requireTmdbConfiguration();

    if (action === "search") {
      const query = typeof body?.query === "string" ? body.query.trim() : "";
      if (!query || query.length > 160) {
        return Response.json({ error: "Enter a source-search phrase under 160 characters." }, { status: 400, headers });
      }
      const results = await searchTmdb(query, language, token);
      return Response.json({ results }, { headers });
    }

    if (action === "import") {
      const sourceId = typeof body?.sourceId === "string" ? body.sourceId : "";
      const imported = await importTmdb(sourceId, language, token);
      return Response.json({ imported }, { headers });
    }

    return Response.json({ error: "Unknown AI source-search action." }, { status: 400, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The AI source request failed.";
    const status = /sign in|administrator/i.test(message) ? 403 : 400;
    console.error("Glacier AI source-search request failed:", message);
    return Response.json({ error: message }, { status, headers });
  }
});
