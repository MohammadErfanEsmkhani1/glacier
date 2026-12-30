# Glacier AI Discovery — knowledge sources and licensing

The AI Library keeps source metadata beside every imported document. Imported material remains a draft until a Glacier administrator has reviewed the exact title match, content, and reuse basis. Search and import are deliberately separated: a search result or public URL is only a candidate, not an automatic match.

## Sources connected in the code

### Wikidata

- Use: structured facts, multilingual English/Persian labels and aliases, descriptions, identifiers, cast/crew relationships, dates, and genres when populated.
- Licence: structured Wikidata data is released under CC0.
- Best for: identity matching and factual metadata. It is not a replacement for plot or scene descriptions.
- Access: Wikidata Action API and entity pages.

### Wikipedia

- Use: English and Persian article extracts and background context.
- Licence: Wikipedia text is generally available under CC BY-SA; each import records an article URL and attribution.
- Best for: plot overview and general context when an article contains it. Review for accuracy and spoilers. An article summary is not a scene transcript.
- Attribution and share-alike requirements must be respected when displaying or adapting imported text.

### TVmaze (series only)

- Use: television-series overview, genres, premiere/end dates, cast, and episode summaries.
- Licence: TVmaze API content is provided under CC BY-SA terms with attribution/share-alike requirements.
- Best for: episode-level plot discovery in television series. It does not provide frame-by-frame scene descriptions.
- Glacier only searches TVmaze when the selected Glacier title is a series. The importer initially stores up to 40 episode descriptions; later episodes can be added selectively.
- Source: https://www.tvmaze.com/api

### Persian Cinema JSON

- Public endpoints:
  - https://modos.github.io/persian-cinema-json/top-imdb.json
  - https://modos.github.io/persian-cinema-json/actor.json
  - https://modos.github.io/persian-cinema-json/actress.json
- Fields include English/Persian names, release year, Persian story, director, cast, genres, ratings, and performer biographies/filmographies.
- The GitHub project is archived and its README describes non-commercial use. No standalone LICENSE file was found in the repository when this integration was reviewed. Its README lists Salam Cinema and Up TV as upstream sources; that project statement does not independently establish a licence for every underlying text or image.
- Glacier searches this source from the Persian source-search pass. Imports are drafts and retain source attribution.

### IMVBox Persian movie dataset

- Repository: https://github.com/mohammad26845/persian_movie_dataset
- Format: CSV/XLSX with English and Persian title fields, Persian and English storylines, year, genre, score, and runtime. The repository reported more than 1,400 records and its last listed update was in 2021, so it is a useful historical starting point rather than a current complete catalogue.
- The repository carries an MIT licence for the repository/code. The README says the data were crawled from IMVBox and requests citation for research. That repository licence does not automatically grant redistribution rights for the underlying IMVBox text.
- IMVBox's own FAQ says its catalogue content is protected by copyright. Use the dataset as a research/identity-matching candidate; do not approve copied synopses for public display without a suitable reuse basis. Prefer original summaries or facts that can be used lawfully.

### Filimo and Namava

- Websites: https://www.filimo.com/ and https://www.namava.ir/
- These are useful Persian-language catalogues for title pages, synopses, genres, ratings, cast, directors, and series episode information when exposed publicly.
- The community project https://github.com/sepehr071/iran-vod-mcp is an unofficial read-only connector for their public catalogues. Its current software is licensed PolyForm Noncommercial 1.0.0. That licence applies to the connector software, not automatically to the catalogue data or text from Filimo/Namava.
- Glacier's URL collector supports public page metadata and schema.org JSON-LD when a page exposes it. It is not a full crawler and does not bypass login, access controls, or anti-bot measures. Some pages may not expose enough structured information to import.

### Owrang Ganjineh Films

- Website: https://owrang.org/films/
- A bilingual Persian/English film metadata index for Iranian and world cinema. Some translations are automated, so check names and synopsis accuracy.
- Owrang describes itself as a metadata index and provides a contact route for copyright concerns. Treat it as a discovery/matching source; assess any text or images separately before public reuse.

## Import formats and collection workflow

The AI Library Admin's **External data gathering** panel supports:

- CSV, TSV, JSON, XLSX, and XLS file uploads (maximum 150 MB and 50,000 records per import). Large files may require a desktop browser with sufficient memory.
- Public HTTPS URLs for JSON/CSV/TSV feeds and pages on the supported source domains (maximum 2 MB per fetched response).
- HTML pages with Open Graph metadata or schema.org JSON-LD fields such as Movie, TVSeries, and TVEpisode. A page without structured metadata may not be importable.
- English/Persian field aliases, title normalization for Persian ی/ي and ک/ك, and exact matching against Glacier titles and known Persian title translations.
- Batches of up to 100 exact-matched records. Each imported synopsis/metadata document gets a browser-generated embedding and is saved as a draft. Unmatched or ambiguous records are not automatically attached to a Glacier title.

The URL collector is intentionally restricted to these domains: IMVBox, Filimo, Namava, Owrang, modos.github.io, raw.githubusercontent.com, and github.com. It follows only a small number of redirects and re-checks the destination host at each step. It does not crawl entire websites.

Excel files are read with the pinned SheetJS Community Edition 0.20.3 ESM module from the official SheetJS CDN. See https://docs.sheetjs.com/docs/getting-started/installation/standalone/.



### CMU Movie Summary Corpus

- Official source: https://www.cs.cmu.edu/~ark/personas/
- Download the 46 MB `MovieSummaries.tar.gz` archive and extract it. It contains movie metadata, plot summaries, and character/actor alignments. The optional character metadata file adds character names and actor credits.
- In Admin → AI Library → Data Import, choose **Select extracted CMU files** and select `movie.metadata.tsv`, `plot_summaries.txt`, and optionally `character.metadata.tsv` in the same file selection. The importer joins the files by the Wikipedia movie ID and creates records containing plot, year, genre, runtime, cast/character credits, and the Wikipedia source URL.
- Only exact title matches in the current Glacier catalogue are eligible for import. Imported documents remain drafts.
- Licence: Creative Commons Attribution-ShareAlike. Preserve attribution and comply with the applicable share-alike terms. Cite the CMU corpus paper when using the data in academic work.

### Wikipedia movie plot dataset (external bulk enrichment)

- Dataset: https://huggingface.co/datasets/vishnupriyavr/wiki-movie-plots-with-summaries
- Direct CSV: https://huggingface.co/datasets/vishnupriyavr/wiki-movie-plots-with-summaries/resolve/main/wiki_movie_plots_deduped_with_summaries.csv
- Contains approximately 34,900 records with English titles, release years, origin/ethnicity, director, cast, genre, Wikipedia page URL, long plot text, and a shorter plot summary.
- Dataset card declares CC BY-SA 4.0. Preserve attribution and comply with share-alike terms; retain the Wikipedia page URL and review provenance for each record.
- Use the Admin panel's “Prepare for Wikipedia plots dataset” preset, download the CSV, and upload it. The importer recognizes the dataset's `Title`, `Release Year`, `Plot`, `PlotSummary`, `Director`, `Cast`, `Genre`, and `Wiki Page` columns. It imports only exact title matches in the existing Glacier catalogue; ambiguous and unmatched records remain excluded.
- This dataset is English-only. Glacier's existing Persian catalogue profiles/translations remain separate; this import does not claim to create Persian translations of the plot text.


### Persian CSV and Filimo data compatibility

- The generic importer accepts UTF-8 CSV/TSV, JSON, XLSX, and XLS files up to 150 MB, with up to 50,000 rows per import. It recognizes common Persian field headers such as عنوان/نام فیلم, خلاصه داستان, سال تولید, ژانر, کارگردان, بازیگران, مدت زمان, امتیاز, and لینک, as well as common English aliases.
- The Filimo ASR dataset's `movie_ids.csv` is a headerless ID/title listing, not a plot dataset. The main Filimo Persian ASR corpus is approximately 36.7 GB of subtitle-derived utterances and is far beyond the current browser uploader's size limit; it needs a separate server-side preprocessing pipeline that groups utterances by video/episode and retains timestamps. Do not upload the raw corpus through the current Admin file picker.
- A normal Filimo/Namava catalogue export with headers and synopsis fields can be imported using the standard workflow. Title-only files may help with catalogue matching but do not add story knowledge.
- The Filimo ASR dataset card describes raw, unvalidated transcriptions. Check the dataset's stated licence and underlying subtitle/content rights before reuse or publication.

## Reuse and review rules

1. A university/non-commercial purpose does not by itself cancel third-party copyright or website terms. The absence of a visible copyright notice does not mean that content is public domain or freely reusable.
2. Keep provider/source name, source URL, licence or permission basis, attribution, language, and retrieval context with every item.
3. Check title, year, format, language, and people before attaching an external record. Ambiguous records stay out of the database until manually matched.
4. Save external imports as drafts. Approve only after checking content accuracy and the applicable reuse basis.
5. Where a synopsis cannot be reused, use factual metadata where appropriate and write an original summary rather than copying the source text.
6. Keep English and Persian documents separate so visitors can search in either language.
7. Keep plot summaries distinct from scene-level descriptions. Do not invent a scene from a synopsis.
8. Do not import images, posters, subtitles, screenplays, reviews, or large scraped datasets without separately checking their rights.
9. Do not expose private API keys or Supabase service-role credentials in browser code.
- OMDb: no clearly suitable open licence for retaining and re-embedding its plot/cast response data was established for this project.
- AniList: its API terms restrict bulk collection/hoarding and constrain competing-service uses; it is not treated as an eligible catalogue backend.
- IMDb downloadable datasets: their terms do not make them a suitable source for building a public online/offline movie-information database.
- Kaggle, subtitle, script, and fan-wiki datasets: availability for download is not proof of permission to reuse their contents.
