# AI Discovery — first-run setup

AI Discovery is an independent feature. It does not use or modify the existing Experience page, its Movie DNA data, or its Detective search functions.

## 1. Apply the Supabase migration

Open the Supabase project connected to this Glacier deployment, then open SQL Editor and run:

**supabase/migrations/202612230005_ai_discovery.sql**

The migration creates public.ai_title_documents, the vector/full-text indexes, row-level security policies, and two RPC functions:

- search_ai_title_documents — hybrid semantic and keyword retrieval.
- recommend_ai_titles — content-based recommendations from a visitor's favourite/recent title IDs.

No service-role key is needed in the browser. The existing is_glacier_admin() function protects the private write operations.

## 2. Deploy the AI data-import Edge Function

Deploy **supabase/functions/ai-data-import/index.ts** as the Supabase Edge Function named **ai-data-import**:

```sh
supabase functions deploy ai-data-import
```

The function is configured with JWT verification in supabase/config.toml and also verifies that the signed-in user passes the existing is_glacier_admin() check. It fetches only public HTTPS URLs on the source-domain allowlist; it does not need an external API key or service-role key in the browser.

The allowlist currently covers IMVBox, Filimo, Namava, Owrang, modos.github.io, raw.githubusercontent.com, and github.com. Responses and redirects are size/host limited. The collector does not bypass login, access controls, or anti-bot measures.

## 3. Build the baseline index

1. Sign in with a Glacier administrator account.
2. Open /admin.
3. Select **AI Library**.
4. Click **Build baseline index**.
5. Keep the page open while the browser downloads the multilingual embedding model and processes the catalogue.

This creates approved English documents from Glacier's existing title, kind, release year, genre, descriptions, cast, and director fields. Where the Persian title_translations table is installed and contains content, matching Persian documents are indexed too.

The initial pass is intentionally sequential to keep memory use lower on older computers. You can run it again after changing catalogue descriptions; existing baseline records are updated instead of duplicated.

## 4. Search the connected public sources

Choose a catalogue title and use **Find free source material**.

The AI Library searches:
- Wikidata in English and Persian for structured facts and multilingual identifiers (CC0).
- Wikipedia in English and Persian for article extracts (CC BY-SA).
- Persian Cinema JSON during the Persian source search for bilingual movie records and actor/actress profiles. The repository is archived and its README describes non-commercial use; review upstream data reuse rights before approval.
- TVmaze in English only when the selected Glacier title is a series (CC BY-SA).

A search result is only a candidate. Select **Load as draft**, check its exact title, year, language, content, source URL, and reuse terms, and then save it as a draft or approve it individually.

## 5. Gather external datasets and website metadata

Open **External data gathering** within AI Library.

### Upload a file

Supported formats: CSV, TSV, JSON, XLSX, and XLS. The file limit is 150 MB and 50,000 rows. Excel uses the first worksheet. The importer recognizes common English/Persian column names such as English title, Persian title, year, genre, director, cast, English synopsis, and Persian story.

There are one-click starting points for:
- The IMVBox Persian movie dataset CSV.
- Persian Cinema JSON's bilingual Top IMDb dataset.

You can also download/prepare an Excel or CSV file yourself, edit its fields, and upload it. Keep the source name and reuse-licence field accurate.

### Fetch a public URL

Paste a public HTTPS URL from a supported source. The collector accepts JSON, CSV/TSV feeds, and HTML pages that expose Open Graph or schema.org JSON-LD metadata (for example Movie, TVSeries, or TVEpisode). A detail page may not expose structured fields, so results vary. This is a page/feed importer—not a whole-site crawler.

### Review and import

The importer:
1. Normalizes English and Persian fields.
2. Matches exact English/Persian titles against Glacier and its available Persian title translations.
3. Leaves unmatched or ambiguous records out of the batch.
4. Shows a preview and processes up to 100 matched records at a time.
5. Generates multilingual browser embeddings and saves all imported documents as **drafts**.

The import does not alter Glacier's movie/series catalogue. Review each imported document in AI Library, verify the source and licence basis, then approve it for public AI search and recommendations. If the external text cannot be reused, write an original synopsis instead.

## 6. Try the public feature

Open /ai-discovery or select **AI Discovery** from the navigation.

- Search accepts a natural-language description in English or Persian.
- When the browser model is unavailable, the page falls back to keyword search.
- Signed-in visitors receive recommendations based on their saved favourites and recently viewed title IDs.
- A visitor needs indexed/approved knowledge for their seed titles and other catalogue titles before recommendations can be useful.

The browser downloads the model from the Hugging Face model repository through Transformers.js. The first use requires a network connection; the browser can cache model files for later visits. No paid inference API is called.

## 7. Persian synonym-assisted search

Apply **supabase/migrations/202612240003_ai_persian_synonym_search.sql** after the original AI Discovery migration. It updates only the AI search RPC; it does not re-index subtitle files or modify existing documents.

When the query contains Persian text, Glacier checks a conservative built-in equivalence list (for example, **شعبده‌بازی → تردستی / چشم‌بندی**). It sends the original query and embedding unchanged, then adds a separate synonym text/vector signal at a lower ranking weight. The original query remains dominant, and the matched excerpt still shows the wording found in the source subtitle.

This expansion is detected from the query text, not the page locale. English-only searches receive no Persian synonyms and keep their existing search scoring. The built-in list is intentionally conservative and can be extended with additional verified Persian equivalents; it is not a general-purpose Persian thesaurus.

## 8. Add subtitle tracks

See **docs/ai-subtitles.md** for the separate subtitle-track migration and workflow. Subtitle tracks support Persian and English SRT, VTT, ASS, and SSA files, episode-specific attachment, timestamped AI dialogue chunks, and separately controlled visitor downloads. Run the subtitle migration manually before using this Admin panel.

## 9. Data, source attribution, and rights

Read **docs/ai-data-sources.md** before approving external imports. A university/non-commercial project is not automatically exempt from third-party copyright or website terms, and the lack of a visible copyright notice does not grant reuse permission. Keep the original URL and source details, distinguish open factual data from copied narrative text, and approve only material with a suitable reuse basis.

## Current limitations

- The URL collector handles public metadata/feed pages on a fixed allowlist; it is not an unrestricted scraper and does not bypass login, bot checks, or access controls.
- Scene-level matching depends on having actual scene descriptions in the library. Existing catalogue fields and episode synopses are not frame-by-frame scene descriptions.
- Recommendations are content-based, not collaborative filtering. They do not learn from other visitors' private lists.
- AI Discovery's SQL migration must be applied before the Admin library, search RPC, and recommendation RPC can operate.
