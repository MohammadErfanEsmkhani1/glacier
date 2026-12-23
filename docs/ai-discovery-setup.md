# AI Discovery — first-run setup

AI Discovery is an independent feature. It does not use or modify the existing Experience page, its Movie DNA data, or its Detective search functions.

## 1. Apply the Supabase migration

Open the Supabase project connected to this Glacier deployment, then open SQL Editor and run:

**supabase/migrations/202612230005_ai_discovery.sql**

The migration creates public.ai_title_documents, the vector/full-text indexes, row-level security policies, and two RPC functions:

- search_ai_title_documents — hybrid semantic and keyword retrieval.
- recommend_ai_titles — content-based recommendations from a visitor's favourite/recent title IDs.

No service-role key is needed in the browser. The existing is_glacier_admin() function protects the private write operations.

## 2. Build the baseline index

1. Sign in with a Glacier administrator account.
2. Open /admin.
3. Select **AI Library**.
4. Click **Build baseline index**.
5. Keep the page open while the browser downloads the multilingual embedding model and processes the catalogue.

This creates approved English documents from Glacier's existing title, genre, description, cast, and director fields. Where the Persian title_translations table is installed and contains content, matching Persian documents are indexed too.

The initial pass is intentionally sequential to keep memory use lower on older computers. You can run it again after changing catalogue descriptions; existing baseline records are updated instead of duplicated.

## 3. Enrich titles with external knowledge

Choose a catalogue title and use **Find free source material**.

The AI Library can search:
- Wikidata for structured title facts, genres, cast/crew relationships, dates, and multilingual labels (CC0).
- Wikipedia for article extracts in English and Persian (CC BY-SA 4.0).
- TVmaze for series overview, cast, and up to 40 episode summaries (CC BY-SA).

External information is loaded into the editor as a draft. Verify that the result refers to the exact title and review its contents and licence before using **Approve & index**. A synopsis is not a scene transcript: do not approve it as a scene description unless it actually describes that scene.

You can also write original plot, scene, character, theme, or setting notes manually.

## 4. Try the public feature

Open /ai-discovery or select **AI Discovery** from the navigation.

- Search accepts a natural-language description in English or Persian.
- When the browser model is unavailable, the page falls back to keyword search.
- Signed-in visitors receive recommendations based on their saved favourites and recently viewed titles.
- A visitor needs indexed/approved knowledge for their seed titles and other catalogue titles before recommendations can be useful.

The browser downloads the model from the Hugging Face model repository through Transformers.js. The first use requires a network connection; the browser can cache model files for later visits. No paid inference API is called.

## 5. Data and licensing

Read docs/ai-data-sources.md before approving external imports. In particular:

- Wikidata structured data is CC0.
- Wikipedia and TVmaze content has attribution/share-alike requirements.
- TMDB is not enabled. Its free developer access is for non-commercial use; commercial use requires a separate licence and a server-side credential.
- IMDb's downloadable datasets are not used as a public website database because their terms restrict republishing them as an online/offline movie-information database.

## Current limitations

- Scene-level matching depends on having scene descriptions in the library. Existing catalogue fields only provide a starting point.
- TVmaze episode summaries can help find episodes, but are not frame-by-frame scene descriptions.
- Recommendations are content-based, not collaborative filtering. They do not learn from other visitors' private lists.
- AI Discovery's SQL migration must be applied before the Admin library, search RPC, and recommendation RPC can operate.
