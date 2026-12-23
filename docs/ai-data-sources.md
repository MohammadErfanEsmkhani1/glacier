# Glacier AI Discovery — knowledge sources and licensing

The AI Library keeps source metadata beside every imported document. Imported data remains a draft until a Glacier administrator has reviewed it.

## Sources enabled in the first implementation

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

TMDB's developer API is free for non-commercial use with the required attribution and branding. A project whose primary purpose is revenue is considered commercial by TMDB and needs a commercial licence. Add TMDB only after confirming the project's use qualifies and obtaining an API key. Keep the key server-side; do not commit it or put it in a public Vite environment variable.

### IMDb datasets

IMDb publishes downloadable non-commercial datasets. Their usage terms and restrictions must be reviewed before storing or redistributing imported material. They are useful for title identity, alternate names, ratings, and credits, but they do not solve scene-level search by themselves.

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
