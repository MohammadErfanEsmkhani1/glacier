import AnimatedCount from './AnimatedCount'
import { translateAdminText } from '../lib/adminI18n'
import { useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllPages } from '../lib/paginatedQuery'
import { AI_EMBEDDING_MODEL, embedDocument } from '../lib/aiEmbeddings'
import {
  buildKnowledgeDrafts,
  normalizeImportTitle,
  parseKnowledgeFile,
  recordsFromRows,
  parseCmuCorpusFiles,
  type ImportedSourceRecord,
} from '../lib/aiDataImport'

type TitleOption = {
  id: string
  title: string
  kind: string
  release_year: number | null
}

type QueueItem = {
  key: string
  record: ImportedSourceRecord
  titleId: string | null
  matchedTitle: string
}

type RemoteImportResponse = {
  type: 'json' | 'csv' | 'html' | 'text'
  url: string
  records?: unknown[]
  record?: Record<string, unknown>
  text?: string
  error?: string
}

type Props = {
  titles: TitleOption[]
  onImported: () => void
}

const imvboxCsv = 'https://raw.githubusercontent.com/mohammad26845/persian_movie_dataset/master/dataset.csv'
const persianCinemaJson = 'https://modos.github.io/persian-cinema-json/top-imdb.json'
const importTemplate = '\uFEFFenglish_title,persian_title,year,kind,genre,director,cast,synopsis_en,synopsis_fa,source_url,external_id\nThe Shawshank Redemption,رستگاری در شاوشنک,1994,movie,Drama,Frank Darabont,"Tim Robbins; Morgan Freeman",,"خلاصه داستان فارسی",https://example.org/title/1,example-1\n'

function inferMatch(record: ImportedSourceRecord, titles: TitleOption[], aliases: Map<string, string[]>) {
  const keys = [record.titleEnglish, record.titlePersian].filter(Boolean).map(normalizeImportTitle)
  if (keys.length === 0) return { titleId: null, matchedTitle: '' }
  let matches = titles.filter((title) => {
    const titleNames = [title.title, ...(aliases.get(title.id) ?? [])].map(normalizeImportTitle)
    return keys.some((key) => titleNames.includes(key))
  })
  if (record.kind) {
    const typed = matches.filter((title) => title.kind === record.kind)
    if (typed.length > 0) matches = typed
  }
  if (record.year) {
    const sameYear = matches.filter((title) => title.release_year === record.year)
    if (sameYear.length > 0) matches = sameYear
  }
  return matches.length === 1
    ? { titleId: matches[0].id, matchedTitle: matches[0].title }
    : { titleId: null, matchedTitle: matches.length > 1 ? 'Several possible matches' : 'No exact match' }
}

function toQueue(records: ImportedSourceRecord[], titles: TitleOption[], aliases: Map<string, string[]>): QueueItem[] {
  return records.map((record, index) => {
    const match = inferMatch(record, titles, aliases)
    return {
      key: record.externalId + ':' + (record.year ?? '') + ':' + index,
      record,
      titleId: match.titleId,
      matchedTitle: match.matchedTitle,
    }
  })
}

export default function AiDataImportPanel({ titles, onImported }: Props) {
  const [sourceName, setSourceName] = useState('External dataset')
  const [sourceLicense, setSourceLicense] = useState('Unverified — administrator review required')
  const [sourceUrl, setSourceUrl] = useState('')
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [reading, setReading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importedKeys, setImportedKeys] = useState<Set<string>>(new Set())
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [progress, setProgress] = useState('')

  const matchedCount = useMemo(() => queue.filter((item) => item.titleId).length, [queue])
  const remainingCount = useMemo(() => queue.filter((item) => item.titleId && !importedKeys.has(item.key)).length, [queue, importedKeys])
  const preview = queue.slice(0, 12)

  async function loadTitleAliases() {
    const client = supabase
    if (!client) return new Map<string, string[]>()
    let rows: Array<{ title_id: string; display_title: string }> = []
    try {
      rows = await fetchAllPages<{ title_id: string; display_title: string }>((from, to) => client.from('title_translations')
        .select('title_id,display_title')
        .eq('language_code', 'fa')
        .order('title_id', { ascending: true })
        .range(from, to))
    } catch {
      return new Map<string, string[]>()
    }
    const output = new Map<string, string[]>()
    for (const row of rows) {
      const titleId = String(row.title_id ?? '')
      const displayTitle = String(row.display_title ?? '')
      if (!titleId || !displayTitle) continue
      output.set(titleId, [...(output.get(titleId) ?? []), displayTitle])
    }
    return output
  }

  async function prepareRows(rows: Record<string, unknown>[], url: string, label: string) {
    const nextAliases = await loadTitleAliases()
    const normalized = recordsFromRows(rows, url)
    if (normalized.length === 0) throw new Error('No film or series records with a recognizable title were found.')
    setQueue(toQueue(normalized, titles, nextAliases))
    setImportedKeys(new Set())
    setStatus('Prepared ' + normalized.length + ' records. Exact title matches are ready for draft import; unmatched records are kept out of the database.')
    setError('')
    if (label) setSourceName(label)
    if (url) setSourceUrl(url)
  }

  async function handleFile(file?: File) {
    if (!file) return
    setReading(true)
    setError('')
    setStatus('Reading ' + file.name + '…')
    try {
      const rows = await parseKnowledgeFile(file)
      await prepareRows(rows, sourceUrl.trim(), sourceName.trim() || file.name)
      setStatus('Read ' + rows.length + ' rows from ' + file.name + '. ' + recordsFromRows(rows).length + ' film/series records were recognized.')
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : 'The selected file could not be read.')
      setStatus('')
    } finally {
      setReading(false)
    }
  }


  async function handleCmuFiles(files: File[]) {
    if (files.length === 0) return
    setReading(true)
    setError('')
    setStatus('Joining CMU movie metadata, plot summaries, and optional character credits…')
    setSourceName('CMU Movie Summary Corpus')
    setSourceLicense('Creative Commons Attribution-ShareAlike; preserve attribution and share-alike terms.')
    try {
      const rows = await parseCmuCorpusFiles(files)
      await prepareRows(rows, '', 'CMU Movie Summary Corpus')
      setStatus('Joined ' + rows.length + ' CMU movie records. Only exact matches to Glacier titles will be eligible for draft import.')
    } catch (fileError) {
      setError(fileError instanceof Error ? fileError.message : 'The selected CMU files could not be joined.')
      setStatus('')
    } finally {
      setReading(false)
    }
  }


  async function fetchUrl(urlOverride?: string, labelOverride?: string, licenseOverride?: string) {
    const client = supabase
    const targetUrl = (urlOverride || sourceUrl).trim()
    if (!client) {
      setError('Supabase is not configured for this deployment.')
      return
    }
    if (!targetUrl) {
      setError('Enter a public HTTPS source URL.')
      return
    }

    setReading(true)
    setError('')
    setStatus('Fetching the public source and extracting structured data…')
    if (labelOverride) setSourceName(labelOverride)
    if (licenseOverride) setSourceLicense(licenseOverride)
    try {
      const { data, error: invokeError } = await client.functions.invoke('ai-data-import', { body: { url: targetUrl } })
      if (invokeError) throw new Error(invokeError.message)
      const result = data as RemoteImportResponse | null
      if (!result || result.error) throw new Error(result?.error || 'The source returned an empty response.')
      let rows: Record<string, unknown>[] = []
      if (result.type === 'json') {
        rows = (result.records ?? []).filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === 'object' && !Array.isArray(row))
      } else if (result.type === 'csv') {
        const file = new File([result.text ?? ''], 'remote.csv', { type: 'text/csv' })
        rows = await parseKnowledgeFile(file)
      } else if (result.type === 'html') {
        rows = result.record ? [result.record] : []
      } else {
        throw new Error('This page did not expose structured film data. Try a title detail page or a JSON/CSV endpoint.')
      }
      await prepareRows(rows, result.url || targetUrl, labelOverride || sourceName)
      setSourceUrl(result.url || targetUrl)
      setStatus('Fetched ' + rows.length + ' source records. Matched ' + recordsFromRows(rows, result.url || targetUrl).length + ' recognizable record(s); review the title matches below.')
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'The public source could not be imported.')
      setStatus('')
    } finally {
      setReading(false)
    }
  }

  async function importMatchedDrafts() {
    const client = supabase
    if (!client || importing) return
    const batch = queue.filter((item) => item.titleId && !importedKeys.has(item.key)).slice(0, 100)
    if (batch.length === 0) {
      setError('There are no exact title matches waiting to be imported.')
      return
    }

    setImporting(true)
    setError('')
    setStatus('Preparing draft documents. Nothing will be published automatically.')
    let saved = 0
    const completed = new Set(importedKeys)
    try {
      for (let index = 0; index < batch.length; index += 1) {
        const item = batch[index]
        const drafts = buildKnowledgeDrafts(
          item.record,
          sourceName.trim() || 'External dataset',
          sourceLicense.trim() || 'Unverified — administrator review required',
        )
        for (const draft of drafts) {
          const selected = titles.find((title) => title.id === item.titleId)
          if (!selected) continue
          const { data: existing, error: existingError } = await client.from('ai_title_documents')
            .select('id,status')
            .eq('title_id', selected.id)
            .eq('document_type', draft.document_type)
            .eq('language_code', draft.language_code)
            .eq('source_external_id', draft.source_external_id)
            .maybeSingle()
          if (existingError) throw existingError
          if (existing) continue
          setProgress('Embedding ' + (index + 1) + ' of ' + batch.length + ' matched records…')
          const embedding = await embedDocument([selected.title, draft.document_title, draft.content].join('. '))
          const { error: saveError } = await client.from('ai_title_documents').insert({
            title_id: selected.id,
            ...draft,
            status: 'draft',
            embedding,
            embedding_model: AI_EMBEDDING_MODEL,
            updated_at: new Date().toISOString(),
          })
          if (saveError) throw saveError
          saved += 1
        }
        completed.add(item.key)
      }
      setImportedKeys(completed)
      setStatus('Saved ' + saved + ' new AI knowledge document(s) as drafts. Existing records were left unchanged. ' + (queue.filter((item) => item.titleId && !completed.has(item.key)).length) + ' matched record(s) remain in the next batch.')
      onImported()
    } catch (importError) {
      setImportedKeys(completed)
      setError(importError instanceof Error ? importError.message : 'The matched records could not be imported.')
      setStatus(saved > 0 ? saved + ' document(s) were saved as drafts before the import stopped. You can safely retry.' : '')
      onImported()
    } finally {
      setProgress('')
      setImporting(false)
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-serif text-xl text-[var(--text)]">{translateAdminText("External data gathering")}</h3>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-[var(--muted)]">{translateAdminText("Bring in bilingual datasets, JSON feeds, and public title pages. Every imported document is saved as a draft and must be checked before approval.")}</p>
        </div>
        <span className="rounded-full border border-[var(--line)] px-3 py-1 text-[10px] text-[var(--muted)]">{translateAdminText("CSV · Excel · JSON · URL")}</span>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="admin-label">{translateAdminText("Source name")}
          <input value={sourceName} onChange={(event) => setSourceName(event.target.value)} className="admin-field mt-2" placeholder={translateAdminText("e.g. IMVBox dataset")} />
        </label>
        <label className="admin-label">{translateAdminText("Reuse licence / permission basis")}
          <input value={sourceLicense} onChange={(event) => setSourceLicense(event.target.value)} className="admin-field mt-2" placeholder={translateAdminText("Unverified — review before approval")} />
        </label>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[var(--line)] p-4">
          <h4 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Upload a dataset")}</h4>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translateAdminText("CSV, TSV, JSON, XLSX and XLS are supported. The first worksheet is used for Excel files. The Wikipedia movie-plots dataset includes long plots and shorter summaries; the CMU corpus can be joined from its extracted metadata, plot, and optional character files.")}</p>
          <label className="admin-secondary mt-3 inline-flex cursor-pointer items-center justify-center">
            {reading ? translateAdminText('Reading source…') : translateAdminText('Choose CSV / Excel / JSON')}
            <input type="file" accept=".csv,.tsv,.txt,.json,.xlsx,.xls" disabled={reading || importing} onChange={(event) => void handleFile(event.target.files?.[0])} className="sr-only" />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <label className="admin-secondary inline-flex cursor-pointer items-center justify-center">
              {translateAdminText("Select extracted CMU files")}
              <input type="file" accept=".tsv,.txt" multiple disabled={reading || importing} onChange={(event) => void handleCmuFiles(Array.from(event.target.files ?? []))} className="sr-only" />
            </label>
            <a href={'data:text/csv;charset=utf-8,' + encodeURIComponent(importTemplate)} download="glacier-ai-import-template.csv" className="text-xs text-[var(--accent)] underline">{translateAdminText("Download CSV template")}</a>
            <button type="button" className="text-xs text-[var(--accent)] underline" onClick={() => { setSourceName('IMVBox Persian movie dataset'); setSourceLicense('Dataset repository is MIT-licensed; underlying IMVBox content reuse rights are not verified.') }}>{translateAdminText("Prepare for IMVBox dataset")}</button>
            <button type="button" className="text-xs text-[var(--accent)] underline" onClick={() => { setSourceName('Wikipedia Movie Plots with AI Plot Summaries'); setSourceLicense('CC BY-SA 4.0 — preserve attribution and share-alike terms; verify source record provenance.') }}>{translateAdminText("Prepare for Wikipedia plots dataset")}</button>
            <a href="https://huggingface.co/datasets/vishnupriyavr/wiki-movie-plots-with-summaries/resolve/main/wiki_movie_plots_deduped_with_summaries.csv" target="_blank" rel="noreferrer" className="text-xs text-[var(--accent)] underline">{translateAdminText("Download Wikipedia plots CSV (94.6 MB)")}</a>
            <a href="https://www.cs.cmu.edu/~ark/personas/data/MovieSummaries.tar.gz" target="_blank" rel="noreferrer" className="text-xs text-[var(--accent)] underline">{translateAdminText("Download CMU corpus archive (46 MB)")}</a>
            <a href="https://github.com/mohammad26845/persian_movie_dataset" target="_blank" rel="noreferrer" className="text-xs text-[var(--accent)] underline">{translateAdminText("Dataset repository")}</a>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] p-4">
          <h4 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Fetch a public URL")}</h4>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Fetches JSON/CSV feeds or structured metadata from a public title page. The current importer supports the listed Iranian sources and GitHub-hosted datasets; it does not bypass login or anti-bot controls.")}</p>
          <label className="admin-label mt-3">{translateAdminText("Public HTTPS URL")}
            <input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} className="admin-field mt-2" placeholder={translateAdminText("https://…")} />
          </label>
          <button type="button" disabled={reading || importing || !sourceUrl.trim()} onClick={() => void fetchUrl()} className="admin-secondary mt-3">{reading ? translateAdminText('Fetching…') : translateAdminText('Fetch URL and prepare import')}</button>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="text-xs text-[var(--accent)] underline" onClick={() => void fetchUrl(imvboxCsv, 'IMVBox Persian movie dataset', 'Dataset repository is MIT-licensed; underlying IMVBox content reuse rights are not verified.')}>{translateAdminText("Load IMVBox CSV")}</button>
            <button type="button" className="text-xs text-[var(--accent)] underline" onClick={() => void fetchUrl(persianCinemaJson, 'Persian Cinema JSON', 'Repository states non-commercial use; upstream content permissions are not verified.')}>{translateAdminText("Load Persian Cinema JSON")}</button>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-[var(--line)] p-4">
        <h4 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Persian and bilingual source directory")}</h4>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="text-xs leading-5">
            <p className="font-semibold text-[var(--text)]">{translateAdminText("IMVBox dataset")}</p>
            <p className="text-[var(--muted)]">{translateAdminText("CSV/XLSX, 1,400+ records reported in 2021, with Persian/English titles and storylines. Older data; verify current title matches and rights.")}</p>
            <a href="https://github.com/mohammad26845/persian_movie_dataset" target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Open dataset")}</a>
          </div>
          <div className="text-xs leading-5">
            <p className="font-semibold text-[var(--text)]">{translateAdminText("Wikidata")}</p>
            <p className="text-[var(--muted)]">{translateAdminText("Already connected in Find free source material. Best for multilingual identifiers, labels, dates, cast and crew facts.")}</p>
            <a href="https://www.wikidata.org/" target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Open Wikidata")}</a>
          </div>
          <div className="text-xs leading-5">
            <p className="font-semibold text-[var(--text)]">{translateAdminText("Filimo / Namava")}</p>
            <p className="text-xs text-[var(--muted)]">{translateAdminText("Persian CSV/Excel/JSON files with title and synopsis columns are supported. Filimo's movie_ids.csv is only an ID/title list; its 36.7 GB subtitle corpus needs a separate preprocessing pipeline and cannot be uploaded here directly.")}</p>
            <p className="text-[var(--muted)]">{translateAdminText("Use a public movie or episode page URL. Site layout and access may change; only metadata exposed by the page is extracted.")}</p>
            <span className="flex gap-2"><a href="https://www.filimo.com/" target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Filimo")}</a><a href="https://www.namava.ir/" target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Namava")}</a></span>
          </div>
          <div className="text-xs leading-5">
            <p className="font-semibold text-[var(--text)]">{translateAdminText("Owrang Ganjineh Films")}</p>
            <p className="text-[var(--muted)]">{translateAdminText("Bilingual film metadata index. Open a detail page in Persian or English and paste its URL above. Check translation accuracy and source terms.")}</p>
            <a href="https://owrang.org/films/" target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Open Owrang Films")}</a>
          </div>
          <div className="text-xs leading-5">
            <p className="font-semibold text-[var(--text)]">{translateAdminText("Persian Cinema JSON")}</p>
            <p className="text-[var(--muted)]">{translateAdminText("Bilingual Top IMDb movie records and Persian actor/actress profiles. Archived project; its README states non-commercial use, but upstream data rights need review.")}</p>
            <a href="https://github.com/modos/persian-cinema-json" target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{translateAdminText("Open JSON project")}</a>
          </div>
        </div>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText(error)}</p>}
      {status && <p role="status" className="mt-4 rounded-lg border border-[var(--line)] p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText(status)}</p>}
      {progress && <p className="mt-2 text-xs font-medium text-[var(--accent)]">{translateAdminText(progress)}</p>}

      {queue.length > 0 && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--muted)]"><AnimatedCount value={queue.length} /> {translateAdminText('records')} · <AnimatedCount value={matchedCount} /> {translateAdminText('exact title matches')} · <AnimatedCount value={queue.length - matchedCount} /> {translateAdminText('unmatched / ambiguous')} · <AnimatedCount value={remainingCount} /> {translateAdminText('waiting for import')}</div>
            <button type="button" disabled={importing || reading || remainingCount === 0} onClick={() => void importMatchedDrafts()} className="admin-primary">{importing ? translateAdminText('Importing drafts…') : translateAdminText('Import next 100 matched records as drafts')}</button>
          </div>
          <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="bg-[var(--surface)] text-[var(--muted)]"><tr><th className="p-3">{translateAdminText("External title")}</th><th className="p-3">{translateAdminText("Year")}</th><th className="p-3">{translateAdminText("Language data")}</th><th className="p-3">{translateAdminText("Glacier match")}</th><th className="p-3">{translateAdminText("Import status")}</th></tr></thead>
              <tbody>
                {preview.map((item) => <tr key={item.key} className="border-t border-[var(--line)]">
                  <td className="p-3"><span className="font-medium text-[var(--text)]">{item.record.titleEnglish || item.record.titlePersian}</span>{item.record.titlePersian && item.record.titleEnglish && <span className="block text-[var(--muted)]">{item.record.titlePersian}</span>}</td>
                  <td className="p-3 text-[var(--muted)]">{item.record.year ?? '—'}</td>
                  <td className="p-3 text-[var(--muted)]">{[item.record.synopsisEnglish ? 'EN' : '', item.record.synopsisPersian ? 'FA' : ''].filter(Boolean).join(' + ') || item.record.language.toUpperCase()}</td>
                  <td className="p-3 text-[var(--muted)]">{translateAdminText(item.matchedTitle || 'No exact match')}</td>
                  <td className="p-3">{importedKeys.has(item.key) ? translateAdminText('Draft saved') : item.titleId ? translateAdminText('Ready') : translateAdminText('Review needed')}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
          {queue.length > preview.length && <p className="mt-2 text-[10px] text-[var(--muted)]">{translateAdminText("Showing the first ")}<AnimatedCount value={preview.length} />{translateAdminText(" records. Batch import processes exact matches throughout the full file.")}</p>}
        </div>
      )}

      <p className="mt-4 text-[10px] leading-5 text-[var(--muted)]">{translateAdminText("Imports are draft-only and do not change the movie catalogue. A missing copyright notice does not itself establish permission to republish text. Keep the original URL, verify reuse terms, and write an original synopsis when the source text cannot be reused. File imports are capped at 50,000 records and 150 MB; URL imports are capped at 2 MB. Large files may require a desktop browser with sufficient memory. For CMU, extract the archive first and select movie.metadata.tsv, plot_summaries.txt, and optionally character.metadata.tsv together. Excel reading loads the official SheetJS 0.20.3 browser module from its CDN.")}</p>
    </section>
  )
}
