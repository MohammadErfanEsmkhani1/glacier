# Glacier AI Discovery — knowledge sources and licensing

The AI Library keeps source metadata beside every imported document. Imported data remains a draft until a Glacier administrator has reviewed it. Search and import are deliberately separated: a search result is only a candidate, not an automatic match.

## Sources enabled in the code

### TVmaze (television series)

- Use: series overview, genre, premiere/end dates, cast, and episode summaries.
- Licence: the free public API uses CC BY-SA with attribution and share-alike requirements.
- Good for: episode-level plot discovery in television series; it does not provide frame-by-frame scene descriptions.
- Public access: the CORS-enabled API. Glacier checks TVmaze during English source searches, including when the selected catalogue title is a movie, because a same-name television adaptation may still be useful. Confirm the format and year before importing.
- The importer initially stores up to 40 episode summaries per series. Later episodes can be added selectively.
- Source: https://www.tvmaze.com/api

### Wikidata

- Use: structured facts, multilingual labels, descriptions, identifiers, cast/crew relationships, dates, genres, and other metadata when populated.
- Licence: CC0 for structured data.
- Good for: identity matching and factual metadata.
- Not a replacement for plot or scene descriptions.
- Public access: Wikidata Action API and entity pages.

### Wikipedia

- Use: article summaries and background context.
- Licence: Wikipedia text is generally available under CC BY-SA; the importer labels summaries CC BY-SA 4.0 and stores an attribution link.
- Good for: plot overview and general context when an article contains it.
- Review before approval; an article summary may contain spoilers or may not describe individual scenes.
- Attribution must remain visible when sourced text is displayed. Adapted text must be handled under the applicable share-alike terms.

### The Movie Database (TMDB) — integrated, disabled until configured

- Use: film and series search, overviews, genres, release/air dates, cast/crew, production facts, and up to 40 available episode overviews from the first four seasons of a series.
- API access: requires a TMDB API Read Access Token stored as a Supabase Edge Function secret. The token is never placed in the browser bundle.
- Licence eligibility: TMDB's developer API is free only for non-commercial use. TMDB defines commercial use by whether the primary purpose is to create revenue for the owner; commercial use requires a separate licence. Do not enable this source until Glacier's intended use is eligible or a commercial licence is obtained.
- Attribution: TMDB requires its approved logo and the notice “This product uses the TMDB API but is not endorsed or certified by TMDB.” in a prominent About/Credits area. Link to https://www.themoviedb.org. Do not modify the approved logo.
- Activation is intentionally blocked until the server-side licence and attribution confirmation flags are set.
- Official sources: https://developer.themoviedb.org/docs/faq and https://developer.themoviedb.org/docs/getting-started

## Sources deliberately not imported

### OMDb

OMDb offers a free API key tier with a daily request limit, but its public API description says the data is contributed and maintained by users; it does not establish a clear open licence granting Glacier the right to retain, re-embed, and republish the returned plot/cast data. It is therefore not used as an AI knowledge ingestion source until a suitable reuse licence is confirmed. See https://www.omdbapi.com/.

### AniList

AniList's API terms prohibit bulk collection/hoarding and restrict use in competing services of the same nature. Glacier is a discovery/recommendation service, so AniList is not treated as an eligible catalogue backend without written permission. See https://docs.anilist.co/guide/terms-of-use.

### IMDb datasets

IMDb publishes downloadable datasets for limited non-commercial use, but its terms prohibit republishing or repurposing the data to create an online/offline movie-information database. For that reason Glacier does not bulk-import IMDb data into its public catalogue.

### Other datasets

Do not ingest Kaggle, subtitle, script, or fan-wiki collections merely because a copy is downloadable. Check the original source, licence, redistribution rights, freshness, and field-level provenance first. Subtitle and screenplay text is commonly copyrighted and should not be copied into Glacier without permission.

## Data quality rules

1. Match external records to a Glacier title using title, year, format, and people; never rely on title text alone.
2. Keep the provider, source URL, licence/terms, attribution, language, and retrieval time with each item.
3. Store external imports as drafts. Approve only after checking that the title match and content are correct.
4. Keep plot summaries distinct from scene-level descriptions. Do not invent a scene from a synopsis.
5. Keep English and Persian documents separate so visitors can search in either language.
6. Re-embed approved content whenever its text or embedding model changes.
7. Do not expose private API keys or Supabase service-role credentials in browser code.
