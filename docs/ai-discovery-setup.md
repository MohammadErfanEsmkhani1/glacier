# AI Discovery — first-run setup

AI Discovery is an independent feature. It does not use or modify the existing Experience page, its Movie DNA data, or its Detective search functions.

## 1. Apply the Supabase migration

Open the Supabase project connected to this Glacier deployment, then open SQL Editor and run:

**supabase/migrations/202612230005_ai_discovery.sql**

The migration creates public.ai_title_documents, the vector/full-text indexes, row-level security policies, and two RPC functions:

- search_ai_title_documents — hybrid semantic and keyword retrieval.
- recommend_ai_titles — content-based recommendations from a visitor's favourite/recent title IDs.

No service-role key is needed in the browser. The existing is_glacier_admin() function protects the private write operations.

## 2. Deploy the AI source-search Edge Function

Deploy **supabase/functions/ai-source-search/index.ts** as the Supabase Edge Function named **ai-source-search**.

It requires a signed-in Glacier administrator and checks the existing is_glacier_admin() function. The TMDB access token is read only from server-side Edge Function secrets; it is never sent to the browser.

## 3. (Optional) Enable TMDB

TMDB integration is present but disabled by default. Before enabling it:

1. Confirm Glacier's use is non-commercial under TMDB's definition, or obtain a commercial licence from TMDB.
2. The AI Discovery page includes a dedicated Credits area for TMDB. Enable it by setting the public Vercel environment variable `VITE_TMDB_ATTRIBUTION_ENABLED=true`. The page uses TMDB's official blue wordmark asset and the exact notice “This product uses the TMDB API but is not endorsed or certified by TMDB.” The logo must remain unmodified and less prominent than the Glacier brand. Verify the approved asset against TMDB's current Logos & Attribution page before enabling.
3. Create a TMDB API Read Access Token from your TMDB account's API settings.
4. Add these secrets to the Supabase project (Dashboard → Edge Functions → Secrets, or the Supabase CLI):

```sh
supabase secrets set TMDB_API_READ_ACCESS_TOKEN=YOUR_TOKEN
supabase secrets set TMDB_USAGE_LICENSE_CONFIRMED=true
supabase secrets set TMDB_ATTRIBUTION_CONFIRMED=true
```

Set the two confirmation flags only after the licence and attribution requirements above have actually been satisfied. Set `VITE_TMDB_ATTRIBUTION_ENABLED=true` in Vercel so the approved logo and exact notice appear in the AI Discovery Credits section; this is a public display switch, not a secret. Redeploy after changing it. If Glacier is commercial and has no TMDB commercial licence, leave the server-side flags unset and TMDB will stay disabled. Do not put the TMDB token in a VITE_ variable or commit it to GitHub.

TMDB search covers movies and TV series in English and Persian. Importing a series can also collect up to 40 available episode overviews from the first four seasons. These are episode summaries, not scene transcripts.

## 4. Build the baseline index

1. Sign in with a Glacier administrator account.
2. Open /admin.
3. Select **AI Library**.
4. Click **Build baseline index**.
5. Keep the page open while the browser downloads the multilingual embedding model and processes the catalogue.

This creates approved English documents from Glacier's existing title, genre, description, cast, and director fields. Where the Persian title_translations table is installed and contains content, matching Persian documents are indexed too.

The initial pass is intentionally sequential to keep memory use lower on older computers. You can run it again after changing catalogue descriptions; existing baseline records are updated instead of duplicated.

## 5. Enrich titles with external knowledge

Choose a catalogue title and use **Find free source material**.

The AI Library searches:
- Wikidata for structured title facts, genres, cast/crew relationships, dates, and multilingual labels (CC0).
- Wikipedia for article extracts in English and Persian (CC BY-SA 4.0).
- TVmaze for English television matches, including same-name TV adaptations, with series overview, cast, and up to 40 episode summaries (CC BY-SA).
- TMDB for movie and series metadata and overviews when its optional server-side configuration is enabled.

Provider failures are displayed separately from successful results, so one unavailable service no longer makes it look as though a source was never searched.

External information is loaded into the editor as a draft. Verify that the result refers to the exact title and review its contents and licence/terms before using **Approve & index**. A synopsis is not a scene transcript: do not approve it as a scene description unless it actually describes that scene.

You can also write original plot, scene, character, theme, or setting notes manually.

## 6. Try the public feature

Open /ai-discovery or select **AI Discovery** from the navigation.

- Search accepts a natural-language description in English or Persian.
- When the browser model is unavailable, the page falls back to keyword search.
- Signed-in visitors receive recommendations based on their saved favourites and recently viewed titles.
- A visitor needs indexed/approved knowledge for their seed titles and other catalogue titles before recommendations can be useful.

The browser downloads the model from the Hugging Face model repository through Transformers.js. The first use requires a network connection; the browser can cache model files for later visits. No paid inference API is called.

## 7. Data and licensing

Read docs/ai-data-sources.md before approving external imports. In particular:

- Wikidata structured data is CC0.
- Wikipedia and TVmaze content has attribution/share-alike requirements.
- TMDB is disabled until licence eligibility, its approved logo, required notice, and a server-side API token are configured.
- OMDb and AniList are not used as import sources because their current terms do not establish suitable permissions for Glacier's intended ingestion/use.
- IMDb's downloadable datasets are not used as a public website database.

## Current limitations

- Scene-level matching depends on having scene descriptions in the library. Existing catalogue fields only provide a starting point.
- TVmaze/TMDB episode summaries can help find episodes, but are not frame-by-frame scene descriptions.
- Recommendations are content-based, not collaborative filtering. They do not learn from other visitors' private lists.
- AI Discovery's SQL migration must be applied before the Admin library, search RPC, and recommendation RPC can operate.
