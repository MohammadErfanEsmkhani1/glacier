# Glacier AI Discovery — knowledge sources and licensing

The AI Library keeps source metadata beside every imported document. Imported data remains a draft until a Glacier administrator has reviewed it.

## Sources enabled in the first implementation

### TVmaze (series only)

- Use: series overview, genre, premiere/end dates, cast, and episode summaries.
- Licence: CC BY-SA. TVmaze explicitly permits use of its public API subject to attribution and share-alike requirements.
- Good for: adding episode-level plot information to television series, which makes fuzzy series search substantially more useful.
- Public access: the CORS-enabled free TVmaze API. The importer initially stores up to 40 episode summaries per series; add later episodes selectively when needed.
- The imported document remains a draft. Link attribution back to the corresponding TVmaze show page and observe the share-alike terms.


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

## Optional sources requiring a separate check

### The Movie Database (TMDB)

TMDB's developer API is available free for non-commercial use with the required attribution and branding. Commercial use requires a commercial licence. It is not enabled in the first implementation because we have not established the project's licence eligibility or configured a server-side API key. Add it only after confirming the use case and licence. Never commit the key or put it in a public Vite environment variable.

### IMDb datasets

IMDb publishes downloadable datasets for limited non-commercial use, but its own terms prohibit republishing or repurposing the data to create an online/offline movie-information database. For that reason Glacier does not bulk-import IMDb data into its public catalogue. It may be used for private research under the applicable terms, not as the public AI knowledge backend.

### Other datasets

Do not ingest Kaggle, subtitle, script, or fan-wiki collections merely because a copy is downloadable. Check the original source, licence, redistribution rights, freshness, and field-level provenance first. Subtitle and screenplay text is commonly copyrighted and should not be copied into Glacier without permission.

## Data quality rules

1. Match external records to a Glacier title using title, year, format, and people; never rely on title text alone.
2. Keep the provider, source URL, licence, attribution, language, and retrieval time with each item.
3. Store external imports as drafts. Approve only after checking that the title match and content are correct.
4. Keep plot summaries distinct from scene-level descriptions. Do not invent a scene from a synopsis.
5. Keep English and Persian documents separate so visitors can search in either language.
6. Re-embed approved content whenever its text or embedding model changes.
7. Do not expose private API keys or Supabase service-role credentials in browser code.
