import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const productionOrigin = "https://glacier-beta-coral.vercel.app";
const allowedOrigin = (origin: string) => {
  try {
    const host = new URL(origin).hostname;
    return host === "glacier-beta-coral.vercel.app"
      || (host.startsWith("glacier-") && host.endsWith(".vercel.app"))
      || host === "localhost"
      || host === "127.0.0.1";
  } catch {
    return false;
  }
};

const dnaSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    identity_summary_en: { type: "string" },
    identity_summary_fa: { type: "string" },
    mood_tags: { type: "array", items: { type: "string" } },
    theme_tags: { type: "array", items: { type: "string" } },
    emotional_tags: { type: "array", items: { type: "string" } },
    story_tags: { type: "array", items: { type: "string" } },
    visual_tags: { type: "array", items: { type: "string" } },
    setting_tags: { type: "array", items: { type: "string" } },
    character_tags: { type: "array", items: { type: "string" } },
    scene_clues_en: { type: "array", items: { type: "string" } },
    scene_clues_fa: { type: "array", items: { type: "string" } },
  },
  required: [
    "identity_summary_en",
    "identity_summary_fa",
    "mood_tags",
    "theme_tags",
    "emotional_tags",
    "story_tags",
    "visual_tags",
    "setting_tags",
    "character_tags",
    "scene_clues_en",
    "scene_clues_fa",
  ],
};

type TitleSource = {
  id: string;
  title: string;
  kind: string;
  release_year: number | null;
  genre: string | null;
  short_description: string | null;
  full_description: string | null;
  actors: string | null;
  director: string | null;
};

type DnaProfile = {
  identity_summary_en: string;
  identity_summary_fa: string;
  mood_tags: string[];
  theme_tags: string[];
  emotional_tags: string[];
  story_tags: string[];
  visual_tags: string[];
  setting_tags: string[];
  character_tags: string[];
  scene_clues_en: string[];
  scene_clues_fa: string[];
};

function cleanString(value: unknown, maximum = 1200) {
  return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}

function cleanTags(value: unknown, maximum = 10) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim().replace(/\s+/g, " ").slice(0, 70))
    .filter(Boolean))].slice(0, maximum);
}

function normalizeProfile(value: unknown): DnaProfile {
  const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    identity_summary_en: cleanString(item.identity_summary_en, 900),
    identity_summary_fa: cleanString(item.identity_summary_fa, 900),
    mood_tags: cleanTags(item.mood_tags),
    theme_tags: cleanTags(item.theme_tags),
    emotional_tags: cleanTags(item.emotional_tags),
    story_tags: cleanTags(item.story_tags),
    visual_tags: cleanTags(item.visual_tags),
    setting_tags: cleanTags(item.setting_tags),
    character_tags: cleanTags(item.character_tags),
    scene_clues_en: cleanTags(item.scene_clues_en, 12),
    scene_clues_fa: cleanTags(item.scene_clues_fa, 12),
  };
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function titleSourceText(title: TitleSource) {
  return [
    `Title: ${title.title}`,
    `Type: ${title.kind}`,
    `Release year: ${title.release_year ?? "Not supplied"}`,
    `Genre: ${title.genre ?? "Not supplied"}`,
    `Short description: ${title.short_description ?? "Not supplied"}`,
    `Full description: ${title.full_description ?? "Not supplied"}`,
    `Cast: ${title.actors ?? "Not supplied"}`,
    `Director: ${title.director ?? "Not supplied"}`,
  ].join("\n").slice(0, 16000);
}

function buildSearchText(title: TitleSource, profile: DnaProfile) {
  return [
    titleSourceText(title),
    `Cinematic identity: ${profile.identity_summary_en}`,
    `Persian cinematic identity: ${profile.identity_summary_fa}`,
    `Moods: ${profile.mood_tags.join(", ")}`,
    `Themes: ${profile.theme_tags.join(", ")}`,
    `Emotional impact: ${profile.emotional_tags.join(", ")}`,
    `Story structure: ${profile.story_tags.join(", ")}`,
    `Visual identity: ${profile.visual_tags.join(", ")}`,
    `Settings: ${profile.setting_tags.join(", ")}`,
    `Character patterns: ${profile.character_tags.join(", ")}`,
    `Remembered scene clues: ${profile.scene_clues_en.join(". ")}`,
    `Persian scene clues: ${profile.scene_clues_fa.join(". ")}`,
  ].join("\n").slice(0, 24000);
}

async function callOpenAiJson(apiKey: string, model: string, source: string): Promise<DnaProfile> {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: "system",
          content: [{
            type: "input_text",
            text: [
              "You create careful, evidence-based cinematic identity profiles for a private movie catalogue.",
              "Use only facts and plot details present in the supplied catalogue fields. Do not use outside knowledge, web search, franchise lore, or assumptions about a movie you may recognize.",
              "Never invent a memorable scene, character, setting, twist, quote, or ending. Scene clues must paraphrase only explicit details in the supplied descriptions; return an empty array when the source does not contain enough detail.",
              "Keep mood, theme, emotional impact, story structure, visual identity, setting, and character patterns distinct.",
              "Use concise lower-case English labels for tags. Do not add a tag unless the source supports it.",
              "Write identity_summary_en in natural English and identity_summary_fa in natural Persian. Both should describe the same identity in 1-3 sentences.",
              "Return JSON matching the supplied schema.",
            ].join(" "),
          }],
        },
        {
          role: "user",
          content: [{ type: "input_text", text: source }],
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "glacier_movie_dna",
          strict: true,
          schema: dnaSchema,
        },
      },
    }),
  });
  const result = await response.json();
  if (!response.ok) {
    console.error("OpenAI Movie DNA generation failed", response.status, result?.error?.code ?? "");
    throw new Error("The AI could not generate a Movie DNA profile. Check the configured model and API key.");
  }

  const outputText = Array.isArray(result?.output)
    ? result.output.flatMap((entry: { content?: unknown[] }) => Array.isArray(entry.content) ? entry.content : [])
      .find((entry: { type?: string }) => entry?.type === "output_text") as { text?: string } | undefined
    : undefined;
  if (!outputText?.text) throw new Error("The AI returned an empty Movie DNA profile.");
  return normalizeProfile(JSON.parse(outputText.text));
}

async function createEmbedding(apiKey: string, input: string): Promise<number[]> {
  const response = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "text-embedding-3-small",
      input: input.slice(0, 24000),
      encoding_format: "float",
    }),
  });
  const result = await response.json();
  if (!response.ok) {
    console.error("OpenAI embedding request failed", response.status, result?.error?.code ?? "");
    throw new Error("The AI search index could not be created. Please try again.");
  }
  const vector = result?.data?.[0]?.embedding;
  if (!Array.isArray(vector) || vector.length !== 1536 || !vector.every((entry: unknown) => typeof entry === "number" && Number.isFinite(entry))) {
    throw new Error("The AI returned an invalid search vector.");
  }
  return vector as number[];
}

function vectorLiteral(vector: number[]) {
  return `[${vector.join(",")}]`;
}

async function requireUser(url: string, anonKey: string, authorization: string) {
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error("Authentication required. Please sign in and try again.");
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
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers });
  if (!allowedOrigin(origin)) return Response.json({ error: "Origin not allowed" }, { status: 403, headers });

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  const generationModel = Deno.env.get("OPENAI_DNA_MODEL") ?? "gpt-6.2-sol";

  if (!url || !serviceKey || !anonKey) {
    return Response.json({ error: "The Experience database function is not configured." }, { status: 500, headers });
  }
  if (!openAiKey) {
    return Response.json({ error: "Experience AI is not configured yet. Add the OPENAI_API_KEY Supabase function secret." }, { status: 503, headers });
  }

  try {
    const authorization = req.headers.get("authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) {
      return Response.json({ error: "Please sign in to use Experience." }, { status: 401, headers });
    }
    const { client: userClient } = await requireUser(url, anonKey, authorization);
    const adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json();
    const action = body?.action;

    if (action === "generate") {
      const { data: isAdmin, error: adminError } = await userClient.rpc("is_glacier_admin");
      if (adminError || isAdmin !== true) {
        return Response.json({ error: "Only a Glacier administrator can generate Movie DNA." }, { status: 403, headers });
      }

      const { data: titles, error: titlesError } = await adminClient
        .from("titles")
        .select("id,title,kind,release_year,genre,short_description,full_description,actors,director")
        .order("title", { ascending: true })
        .limit(1000);
      if (titlesError) throw titlesError;

      const titleRows = (titles ?? []) as TitleSource[];
      const titleIds = titleRows.map((title) => title.id);
      const { data: existingRows, error: existingError } = titleIds.length
        ? await adminClient.from("title_dna").select("title_id,source_fingerprint,status").in("title_id", titleIds)
        : { data: [], error: null };
      if (existingError) throw existingError;

      const existingById = new Map((existingRows ?? []).map((row: { title_id: string; source_fingerprint: string }) => [row.title_id, row.source_fingerprint]));
      const candidates: Array<{ title: TitleSource; source: string; fingerprint: string }> = [];
      for (const title of titleRows) {
        const source = titleSourceText(title);
        const fingerprint = await sha256(source);
        if (existingById.get(title.id) !== fingerprint) candidates.push({ title, source, fingerprint });
      }

      const requestedLimit = Number.isFinite(Number(body?.limit)) ? Number(body.limit) : 4;
      const batchLimit = Math.max(1, Math.min(4, Math.floor(requestedLimit)));
      const batch = candidates.slice(0, batchLimit);
      const generated: string[] = [];
      const failures: Array<{ title: string; error: string }> = [];

      for (const entry of batch) {
        try {
          const profile = await callOpenAiJson(openAiKey, generationModel, entry.source);
          const searchText = buildSearchText(entry.title, profile);
          const embedding = await createEmbedding(openAiKey, searchText);
          const { error: saveError } = await adminClient.from("title_dna").upsert({
            title_id: entry.title.id,
            ...profile,
            search_text: searchText,
            embedding: vectorLiteral(embedding),
            embedding_model: "text-embedding-3-small",
            generation_model: generationModel,
            source_fingerprint: entry.fingerprint,
            status: "draft",
            generated_at: new Date().toISOString(),
            reviewed_at: null,
            reviewed_by: null,
          }, { onConflict: "title_id" });
          if (saveError) throw saveError;
          generated.push(entry.title.id);
        } catch (error) {
          failures.push({
            title: entry.title.title,
            error: error instanceof Error ? error.message : "Could not generate this title's DNA.",
          });
        }
      }

      return Response.json({
        generated: generated.length,
        remaining: Math.max(0, candidates.length - generated.length - failures.length),
        generatedTitleIds: generated,
        failures,
      }, { headers });
    }

    if (action === "detect") {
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

      const queryEmbedding = await createEmbedding(openAiKey, description);
      const { data: matches, error: matchError } = await adminClient.rpc("match_title_dna", {
        p_query_embedding: vectorLiteral(queryEmbedding),
        p_match_count: 8,
      });
      if (matchError) throw matchError;

      return Response.json({
        matches: matches ?? [],
        searchedCatalogueOnly: true,
      }, { headers });
    }

    return Response.json({ error: "Unknown Experience action." }, { status: 400, headers });
  } catch (error) {
    console.error("Glacier Experience request failed:", error);
    return Response.json({
      error: error instanceof Error ? error.message : "The Experience request could not be completed.",
    }, { status: 500, headers });
  }
});
