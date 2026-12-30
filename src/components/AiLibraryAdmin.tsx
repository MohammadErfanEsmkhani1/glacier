import AnimatedCount from './AnimatedCount'
import { translateAdminText } from '../lib/adminI18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCurrentLocale, translateGenres } from '../lib/i18n'
import { fetchAllPages } from '../lib/paginatedQuery'
import { AI_EMBEDDING_MODEL, embedDocument } from '../lib/aiEmbeddings'
import { importKnowledgeSource, searchKnowledgeSources, type KnowledgeSourceHit } from '../lib/aiKnowledgeSources'
import AiDataImportPanel from './AiDataImportPanel'

type AiDocumentType = 'overview' | 'plot' | 'scene' | 'character' | 'theme' | 'setting' | 'cast' | 'other'
type AiDocumentStatus = 'draft' | 'approved'
type TitleOption = { id: string; title: string; kind: string; release_year: number | null; genre: string | null; persian_genre?: string; poster_url: string | null }
type BaselineTitle = {
  id: string
  title: string
  kind: string
  release_year: number | null
  genre: string | null
  short_description: string | null
  full_description: string | null
  actors: string | null
  director: string | null
}
type TranslationRow = {
  title_id: string
  display_title: string
  short_description: string
  full_description: string
}
type ExistingBaseline = {
  source_external_id: string | null
  content: string
  embedding_model: string
}
type AiDocument = {
  id: string
  title_id: string
  document_type: AiDocumentType
  document_title: string
  content: string
  language_code: 'en' | 'fa'
  source_name: string
  source_url: string | null
  source_license: string
  source_attribution: string
  source_external_id: string | null
  status: AiDocumentStatus
  embedding_model: string
  created_at: string
}
type Draft = Omit<AiDocument, 'id' | 'title_id' | 'created_at' | 'embedding_model' | 'status'> & { id?: string }

const emptyDraft: Draft = {
  document_type: 'overview',
  document_title: '',
  content: '',
  language_code: 'en',
  source_name: 'Manual entry',
  source_url: null,
  source_license: 'Original',
  source_attribution: '',
  source_external_id: null,
}


type CatalogueTitlePickerProps = {
  titles: TitleOption[]
  selectedTitleId: string
  label: string
  resultsId: string
  onSelect: (titleId: string) => void
}

function CatalogueTitlePicker({ titles, selectedTitleId, label, resultsId, onSelect }: CatalogueTitlePickerProps) {
  const [search, setSearch] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const selectedTitle = useMemo(() => titles.find((title) => title.id === selectedTitleId), [titles, selectedTitleId])
  const filteredTitles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    return titles.filter((title) => !query || [
      title.title,
      title.kind,
      title.release_year ?? '',
      title.genre ?? '',
    ].join(' ').toLocaleLowerCase().includes(query))
  }, [titles, search])

  function selectTitle(nextTitleId: string) {
    onSelect(nextTitleId)
    setSearch('')
    setIsOpen(false)
  }

  useEffect(() => {
    if (!isOpen) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [isOpen])

  useEffect(() => {
    setSearch('')
    setIsOpen(false)
  }, [selectedTitleId])

  return (
    <div ref={pickerRef} className="relative w-full">
      <label className="admin-label">{label}
        <div className="admin-search-wrap mt-2">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={resultsId}
            value={isOpen ? search : (selectedTitle?.title ?? '')}
            onFocus={() => { setSearch(selectedTitle?.title ?? ''); setIsOpen(true) }}
            onChange={(event) => { setSearch(event.target.value); setIsOpen(true) }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setIsOpen(false)
                event.preventDefault()
              } else if (event.key === 'Enter' && isOpen && filteredTitles.length > 0) {
                event.preventDefault()
                selectTitle(filteredTitles[0].id)
              }
            }}
            className={selectedTitle && !isOpen ? "admin-field admin-search-field is-selected pr-14" : "admin-field admin-search-field pr-14"}
            placeholder={translateAdminText("Type to search, or open to browse all titles")}
          />
          {isOpen && search.length > 0 && (
            <button
              type="button"
              aria-label={translateAdminText("Clear title search")}
              title={translateAdminText("Clear search")}
              onClick={() => setSearch('')}
              className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 active:scale-95"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="h-5 w-5"><path d="m18 6-12 12M6 6l12 12" /></svg>
            </button>
          )}
        </div>
      </label>
      {isOpen && (
        <div id={resultsId} role="listbox" aria-label={translateAdminText("Matching titles")} className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
          <p className="px-3 py-2 text-xs text-[var(--muted)]">
            {search.trim()
              ? filteredTitles.length === 0
                ? 'No matching titles'
                : filteredTitles.length + ' matching ' + (filteredTitles.length === 1 ? 'title' : 'titles')
              : 'Browse all ' + titles.length + ' titles'}
          </p>
          {filteredTitles.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={item.id === selectedTitleId}
              onClick={() => selectTitle(item.id)}
              className={item.id === selectedTitleId
                ? 'flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] p-3 text-left'
                : 'flex w-full items-center justify-between gap-3 rounded-lg border border-transparent p-3 text-left transition hover:border-[var(--line)] hover:bg-[var(--surface)]'}
            >
              <span className="flex min-w-0 items-center gap-3">
                {item.poster_url
                  ? <img src={item.poster_url} alt="" loading="lazy" className="h-12 w-8 shrink-0 rounded-md border border-[var(--line)] object-cover shadow-sm" />
                  : <span aria-hidden="true" className="flex h-12 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--page)] text-[var(--muted)]"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M16 3v18M4 8h4m8 0h4M4 16h4m8 0h4" /></svg></span>}
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-[var(--text)]">{item.title} <span className="text-xs text-[var(--muted)]">({item.release_year ?? '—'})</span></span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">{item.kind === 'movie' ? translateAdminText('Movie') : translateAdminText('Series')} · {item.genre ? translateGenres(item.genre ?? '', item.persian_genre) : translateAdminText('No genre set')}</span>
                </span>
              </span>
              <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{item.id === selectedTitleId ? translateAdminText('Selected') : translateAdminText('Select')}</span>
            </button>
          ))}
          {filteredTitles.length === 0 && <p className="px-3 pb-3 text-sm text-[var(--muted)]">{translateAdminText("Try another title, release year, or genre.")}</p>}
        </div>
      )}
      {selectedTitle && <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
        <span>{translateAdminText("Selected title:")} <span className="font-medium text-[var(--text)]">{selectedTitle.title} ({selectedTitle.release_year ?? '—'})</span></span>
        <button type="button" onClick={() => selectTitle('')} className="ai-library-clear-selection font-medium text-[var(--accent)] underline underline-offset-2">{translateAdminText("Clear selection")}</button>
      </div>}
    </div>
  )
}

export default function AiLibraryAdmin() {
  const [titles, setTitles] = useState<TitleOption[]>([])
  const [selectedTitleId, setSelectedTitleId] = useState('')
  const [documents, setDocuments] = useState<AiDocument[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [sourceHits, setSourceHits] = useState<KnowledgeSourceHit[]>([])
  const sourceSearchRequest = useRef(0)
  const draftCardRef = useRef<HTMLDivElement>(null)
  const [focusDraftCard, setFocusDraftCard] = useState(false)
  const [sourceWarnings, setSourceWarnings] = useState<string[]>([])
  const [loadingTitles, setLoadingTitles] = useState(true)
  const [loadingDocuments, setLoadingDocuments] = useState(false)
  const [searchingSources, setSearchingSources] = useState(false)
  const [saving, setSaving] = useState(false)
  const [indexingMetadata, setIndexingMetadata] = useState(false)
  const [documentRefresh, setDocumentRefresh] = useState(0)
  const [indexProgress, setIndexProgress] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const selectedTitle = useMemo(() => titles.find((title) => title.id === selectedTitleId), [titles, selectedTitleId])

  useEffect(() => {
    if (!focusDraftCard) return
    const draftCard = draftCardRef.current
    if (draftCard) {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      draftCard.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
      draftCard.focus({ preventScroll: true })
    }
    setFocusDraftCard(false)
  }, [focusDraftCard])

  useEffect(() => {
    const client = supabase
    if (!client) {
      setLoadingTitles(false)
      setError('Supabase is not configured for this deployment.')
      return
    }

    let active = true
    void fetchAllPages<TitleOption>((from, to) => client
      .from('titles')
      .select('id,title,kind,release_year,genre,poster_url')
      .order('title', { ascending: true })
      .range(from, to))
      .then(async (rows) => {
        if (!active) return
        let persianGenres = new Map<string, string>()
        try {
          const genreRows = await fetchAllPages<{ title_id: string; persian_genre: string }>((from, to) => client
            .from('title_translations')
            .select('title_id,persian_genre')
            .eq('language_code', 'fa')
            .order('title_id', { ascending: true })
            .range(from, to))
          persianGenres = new Map(genreRows.map((row) => [row.title_id, row.persian_genre ?? '']))
        } catch (genreError) {
          console.info('Admin-managed Persian genres are not available in the AI library selector yet:', genreError)
        }
        if (active) setTitles(rows.map((item) => ({ ...item, persian_genre: persianGenres.get(item.id) ?? '' })))
      }).catch((queryError: unknown) => {
        if (active) setError(queryError instanceof Error ? queryError.message : 'The catalogue titles could not be loaded.')
      }).finally(() => { if (active) setLoadingTitles(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const client = supabase
    if (!client || !selectedTitleId) {
      setDocuments([])
      return
    }

    let active = true
    setLoadingDocuments(true)
    void Promise.resolve(
      client.from('ai_title_documents')
        .select('id,title_id,document_type,document_title,content,language_code,source_name,source_url,source_license,source_attribution,source_external_id,status,embedding_model,created_at')
        .eq('title_id', selectedTitleId)
        .order('created_at', { ascending: false }),
    ).then(({ data, error: queryError }) => {
        if (!active) return
        if (queryError) setError(queryError.message)
        else setDocuments((data ?? []) as AiDocument[])
      }).finally(() => { if (active) setLoadingDocuments(false) })
    return () => { active = false }
  }, [selectedTitleId, documentRefresh])

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function startNewDocument() {
    setDraft({ ...emptyDraft, language_code: getCurrentLocale() })
    setNotice('')
    setError('')
  }

  function chooseTitle(nextTitleId: string) {
    sourceSearchRequest.current += 1
    setSearchingSources(false)
    setSelectedTitleId(nextTitleId)
    setSourceHits([])
    setSourceWarnings([])
    setNotice('')
    setError('')
    startNewDocument()
  }

  function editDocument(document: AiDocument) {
    setDraft({
      id: document.id,
      document_type: document.document_type,
      document_title: document.document_title,
      content: document.content,
      language_code: document.language_code,
      source_name: document.source_name,
      source_url: document.source_url,
      source_license: document.source_license,
      source_attribution: document.source_attribution,
      source_external_id: document.source_external_id,
    })
    setNotice('')
    setError('')
  }

  async function findSources() {
    if (!selectedTitle) return
    const requestId = ++sourceSearchRequest.current
    const searchedTitleId = selectedTitle.id
    setSearchingSources(true)
    setSourceHits([])
    setNotice('')
    setError('')
    setSourceWarnings([])
    try {
      const query = selectedTitle.title
      // TVmaze is limited to series. Persian Cinema JSON is searched from
      // the Persian pass; Wikidata and Wikipedia are checked in both languages.
      const languageResults = await Promise.allSettled([
        searchKnowledgeSources(query, 'en', { includeTvmaze: selectedTitle.kind === 'series' }),
        searchKnowledgeSources(query, 'fa'),
      ])
      if (requestId !== sourceSearchRequest.current) return
      const hits = languageResults.flatMap((result) => result.status === 'fulfilled' ? result.value.hits : [])
      const warnings = languageResults.flatMap((result) => result.status === 'fulfilled'
        ? result.value.errors
        : [result.reason instanceof Error ? result.reason.message : 'A public source failed.'])
      const uniqueHits = [...new Map(hits.map((hit) => [hit.provider + ':' + hit.language + ':' + hit.id, hit])).values()]
      setSourceHits(uniqueHits)
      setSourceWarnings(warnings)
      if (uniqueHits.length === 0) {
        setNotice(warnings.length ? 'No source returned a result. Check the source warnings below.' : 'No matching records were found in the enabled sources. You can still add information manually.')
      }
    } catch (sourceError) {
      if (requestId === sourceSearchRequest.current) {
        setError(sourceError instanceof Error ? sourceError.message : 'Free knowledge sources could not be searched.')
      }
    } finally {
      if (requestId === sourceSearchRequest.current && selectedTitleId === searchedTitleId) {
        setSearchingSources(false)
      }
    }
  }

  async function useSource(hit: KnowledgeSourceHit) {
    setError('')
    setNotice('Importing and checking the source…')
    try {
      const imported = await importKnowledgeSource(hit)
      setDraft({
        ...emptyDraft,
        document_type: hit.provider === 'wikidata' ? 'other' : hit.provider === 'tvmaze' || (hit.provider === 'persian-cinema-json' && hit.recordType === 'movie') ? 'plot' : hit.provider === 'persian-cinema-json' && hit.recordType === 'actor' ? 'cast' : 'overview',
        document_title: hit.title,
        content: imported.content,
        language_code: hit.language,
        source_name: imported.source_name,
        source_url: imported.source_url,
        source_license: imported.source_license,
        source_attribution: imported.source_attribution,
        source_external_id: imported.source_external_id,
      })
      sourceSearchRequest.current += 1
      setSearchingSources(false)
      setSourceHits([])
      setSourceWarnings([])
      setNotice('Source content loaded as a draft. Review it before publishing.')
      setFocusDraftCard(true)
    } catch (sourceError) {
      setError(sourceError instanceof Error ? sourceError.message : 'The source could not be imported.')
      setNotice('')
    }
  }

  async function indexCatalogueMetadata() {
    const client = supabase
    if (!client || indexingMetadata) return

    setIndexingMetadata(true)
    setIndexProgress('Reading the existing catalogue…')
    setError('')
    setNotice('Preparing baseline knowledge from Glacier catalogue records.')
    let completed = 0

    try {
      const catalogue = await fetchAllPages<BaselineTitle>((from, to) => client
        .from('titles')
        .select('id,title,kind,release_year,genre,short_description,full_description,actors,director')
        .order('title', { ascending: true })
        .range(from, to))

      let translations: TranslationRow[] = []
      try {
        translations = await fetchAllPages<TranslationRow>((from, to) => client
          .from('title_translations')
          .select('title_id,display_title,short_description,full_description')
          .eq('language_code', 'fa')
          .order('title_id', { ascending: true })
          .range(from, to))
      } catch (translationError) {
        console.info('Persian baseline documents are skipped because title translations are unavailable:', translationError)
      }

      const existing = await fetchAllPages<ExistingBaseline>((from, to) => client
        .from('ai_title_documents')
        .select('source_external_id,content,embedding_model')
        .eq('source_name', 'Glacier catalogue')
        .order('source_external_id', { ascending: true })
        .range(from, to))
      const existingBySourceId = new Map(
        existing.flatMap((document) => document.source_external_id
          ? [[document.source_external_id, { content: document.content, embedding_model: document.embedding_model }] as const]
          : []),
      )
      const titleById = new Map(catalogue.map((title) => [title.id, title] as const))

      const jobs: Array<{
        title_id: string
        document_title: string
        content: string
        language_code: 'en' | 'fa'
        source_external_id: string
      }> = catalogue.map((title) => {
        const content = [
          'Title: ' + title.title,
          'Format: ' + title.kind,
          title.release_year ? 'Release year: ' + title.release_year : '',
          title.genre ? 'Genres: ' + title.genre : '',
          title.short_description ? 'Short synopsis: ' + title.short_description : '',
          title.full_description ? 'Detailed synopsis: ' + title.full_description : '',
          title.actors ? 'Cast: ' + title.actors : '',
          title.director ? 'Director: ' + title.director : '',
        ].filter(Boolean).join('\n')
        return {
          title_id: title.id,
          document_title: title.title + ' — catalogue profile',
          content,
          language_code: 'en' as const,
          source_external_id: 'glacier-catalogue-en:' + title.id,
        }
      })

      for (const translation of translations) {
        const title = titleById.get(translation.title_id)
        if (!title) continue
        const content = [
          translation.display_title ? 'عنوان: ' + translation.display_title : '',
          'نام اصلی: ' + title.title,
          translation.short_description ? 'خلاصه: ' + translation.short_description : '',
          translation.full_description ? 'شرح داستان: ' + translation.full_description : '',
        ].filter(Boolean).join('\n')
        if (content.trim() === 'نام اصلی: ' + title.title) continue
        jobs.push({
          title_id: title.id,
          document_title: (translation.display_title || title.title) + ' — مشخصات مجموعه',
          content,
          language_code: 'fa' as const,
          source_external_id: 'glacier-catalogue-fa:' + title.id,
        })
      }

      if (jobs.length === 0) {
        setIndexProgress('')
        setNotice('There are no catalogue records available to index.')
        return
      }

      const pendingJobs = jobs.filter((job) => {
        const previous = existingBySourceId.get(job.source_external_id)
        return !previous
          || previous.content !== job.content
          || previous.embedding_model !== AI_EMBEDDING_MODEL
      })
      const skippedCount = jobs.length - pendingJobs.length
      if (pendingJobs.length === 0) {
        setIndexProgress('')
        setNotice('The baseline index is already up to date. No embeddings needed to be regenerated.')
        return
      }

      setIndexProgress('Indexed 0 of ' + pendingJobs.length + ' documents.')
      for (const job of pendingJobs) {
        const relatedTitle = titleById.get(job.title_id)
        const embeddingText = [relatedTitle?.title, job.document_title, job.content].filter(Boolean).join('. ')
        const embedding = await embedDocument(embeddingText)
        const payload = {
          title_id: job.title_id,
          document_type: 'overview',
          document_title: job.document_title,
          content: job.content,
          language_code: job.language_code,
          source_name: 'Glacier catalogue',
          source_url: null,
          source_license: 'Original Glacier catalogue content',
          source_attribution: 'Information from the existing public Glacier catalogue.',
          source_external_id: job.source_external_id,
          status: 'approved',
          embedding,
          embedding_model: AI_EMBEDDING_MODEL,
          updated_at: new Date().toISOString(),
        }
        const { error: saveError } = await client.from('ai_title_documents').upsert(payload, {
          onConflict: 'title_id,document_type,language_code,source_external_id',
        })
        if (saveError) throw saveError
        completed += 1
        if (completed % 5 === 0 || completed === jobs.length) {
          setIndexProgress('Indexed ' + completed + ' of ' + jobs.length + ' documents.')
          setNotice('Building baseline AI knowledge. Keep this page open while the browser model indexes the catalogue.')
        }
      }

      setIndexProgress('')
      setNotice('Baseline indexing completed: ' + completed + ' new or updated document(s); ' + skippedCount + ' unchanged document(s) skipped. Approved for AI search and recommendations.')
      if (selectedTitleId) {
        const { data, error: reloadError } = await client.from('ai_title_documents')
          .select('id,title_id,document_type,document_title,content,language_code,source_name,source_url,source_license,source_attribution,source_external_id,status,embedding_model,created_at')
          .eq('title_id', selectedTitleId)
          .order('created_at', { ascending: false })
        if (!reloadError) setDocuments((data ?? []) as AiDocument[])
      }
    } catch (indexError) {
      setError(indexError instanceof Error ? indexError.message : 'The catalogue could not be indexed.')
      setNotice(completed > 0
        ? 'Indexing stopped after ' + completed + ' document(s). You can safely run it again; completed entries are updated rather than duplicated.'
        : '')
    } finally {
      setIndexingMetadata(false)
    }
  }

  async function saveDocument(status: AiDocumentStatus) {
    const client = supabase
    if (!client || !selectedTitle) return
    if (!draft.content.trim()) {
      setError('Add some content before saving.')
      return
    }

    setSaving(true)
    setError('')
    setNotice('Generating a local embedding and saving…')
    try {
      const embeddingText = [selectedTitle.title, draft.document_title, draft.content].filter(Boolean).join('. ')
      const embedding = await embedDocument(embeddingText)
      const payload = {
        ...(draft.id ? { id: draft.id } : {}),
        title_id: selectedTitle.id,
        document_type: draft.document_type,
        document_title: draft.document_title.trim(),
        content: draft.content.trim(),
        language_code: draft.language_code,
        source_name: draft.source_name.trim() || 'Manual entry',
        source_url: draft.source_url?.trim() || null,
        source_license: draft.source_license.trim() || 'Unspecified',
        source_attribution: draft.source_attribution.trim(),
        source_external_id: draft.source_external_id,
        status,
        embedding,
        embedding_model: AI_EMBEDDING_MODEL,
        updated_at: new Date().toISOString(),
      }

      const saveRequest = draft.id
        ? client.from('ai_title_documents').upsert(payload)
        : client.from('ai_title_documents').upsert(payload, {
            onConflict: 'title_id,document_type,language_code,source_external_id',
          })
      const { error: saveError } = await saveRequest
      if (saveError) throw saveError
      setDraft({ ...emptyDraft, language_code: getCurrentLocale() })
      setSourceHits([])
      setNotice(status === 'approved' ? 'Document saved and approved for public search.' : 'Document saved as a draft.')
      const { data, error: reloadError } = await client.from('ai_title_documents')
        .select('id,title_id,document_type,document_title,content,language_code,source_name,source_url,source_license,source_attribution,source_external_id,status,embedding_model,created_at')
        .eq('title_id', selectedTitle.id)
        .order('created_at', { ascending: false })
      if (reloadError) setError(reloadError.message)
      else setDocuments((data ?? []) as AiDocument[])
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The document could not be saved.')
      setNotice('')
    } finally {
      setSaving(false)
    }
  }

  async function deleteDocument(documentId: string) {
    const client = supabase
    if (!client || !window.confirm('Delete this AI knowledge document?')) return
    const { error: deleteError } = await client.from('ai_title_documents').delete().eq('id', documentId)
    if (deleteError) setError(deleteError.message)
    else {
      setDocuments((current) => current.filter((item) => item.id !== documentId))
      if (draft.id === documentId) startNewDocument()
      setNotice('Knowledge document deleted.')
    }
  }

  if (loadingTitles) return <section className="ai-library-admin admin-panel mt-7"><p className="text-sm text-[var(--muted)]">{translateAdminText("Loading catalogue titles…")}</p></section>

  return (
    <section className="ai-library-admin mt-7 space-y-6">
      <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("AI Library")}</h2>

      {(error || notice) && <div className="space-y-3">
        {error && <p role="alert" className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText(error)}</p>}
        {notice && <p role="status" className="rounded-lg border border-[var(--line)] bg-[var(--page)] p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText(notice)}</p>}
      </div>}

      <section className="admin-panel space-y-5">
        <div>
          <h3 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Data gathering")}</h3>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">{translateAdminText("Prepare Glacier’s starting knowledge, then bring in additional information from external datasets and public sources.")}</p>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Build baseline catalogue index")}</h4>
              <p className="mt-2 max-w-3xl text-xs leading-5 text-[var(--muted)]">{translateAdminText("This creates an initial AI knowledge profile for every catalogue title from the information Glacier already stores: title, format, year, genres, descriptions, cast, and director. Available Persian title translations are indexed too. The browser model turns these profiles into embeddings, giving semantic search and recommendations a useful starting point before richer plot or scene information is added. Unchanged entries are skipped on later runs, so rebuilding the baseline does not duplicate them.")}</p>
              {indexProgress && <p className="mt-2 text-xs font-medium text-[var(--accent)]">{translateAdminText(indexProgress)}</p>}
            </div>
            <button type="button" disabled={indexingMetadata || saving || !titles.length} onClick={() => void indexCatalogueMetadata()} className="admin-primary shrink-0">{indexingMetadata ? translateAdminText('Indexing catalogue…') : translateAdminText('Build baseline index')}</button>
          </div>
        </div>

        {titles.length === 0
          ? <p className="text-sm text-[var(--muted)]">{translateAdminText("No catalogue titles are available yet.")}</p>
          : <>
            <AiDataImportPanel
              titles={titles}
              onImported={() => setDocumentRefresh((current) => current + 1)}
            />

            <div className="border-t border-[var(--line)] pt-5">
              <div>
                <h4 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Search public knowledge sources")}</h4>
                <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Search the enabled free sources in English and Persian for a selected catalogue title. Source results are loaded into the knowledge editor as drafts for review.")}</p>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                <CatalogueTitlePicker
                  titles={titles}
                  selectedTitleId={selectedTitleId}
                  label={translateAdminText("Select a catalogue title")}
                  resultsId="ai-library-source-title-results"
                  onSelect={chooseTitle}
                />
                <button type="button" disabled={!selectedTitle || searchingSources} onClick={() => void findSources()} className="admin-secondary md:mt-6 md:self-start">{searchingSources ? translateAdminText('Searching English and Persian sources…') : translateAdminText('Find free source material')}</button>
              </div>
              {!selectedTitle && <p className="text-xs text-[var(--muted)]">{translateAdminText("Select an existing catalogue title to search public knowledge sources. Clearing the selection also clears any source results.")}</p>}
              {sourceWarnings.length > 0 && <p role="status" className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Some sources could not be searched: ")}{sourceWarnings.map(translateAdminText).join(' · ')}</p>}
              {selectedTitle && sourceHits.length > 0 && <div className="mt-5 space-y-2">
                <h5 className="text-sm font-semibold text-[var(--text)]">{translateAdminText("Public source matches")}</h5>
                {sourceHits.map((hit) => <div key={hit.provider + ':' + hit.id} className="ai-source-match-card flex flex-col justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)]">{hit.title} <span className="text-[10px] uppercase text-[var(--accent)]">{hit.provider}</span></p>
                    {hit.description && <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{hit.description}</p>}
                    <p className="mt-1 text-[10px] uppercase tracking-wide text-[var(--muted)]">{hit.language.toUpperCase()} {translateAdminText("language")}</p>
                    <a href={hit.url} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-[10px] text-[var(--accent)] underline">{hit.url}</a>
                  </div>
                  <button type="button" onClick={() => void useSource(hit)} className="admin-secondary shrink-0">{translateAdminText("Load as draft")}</button>
                </div>)}
              </div>}
            </div>
          </>}
      </section>

      <section className="admin-panel space-y-5">
        <div>
          <h3 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Data management")}</h3>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">{translateAdminText("Choose a catalogue title to review its AI knowledge documents, edit their contents, or approve them for search and recommendations.")}</p>
        </div>

        {titles.length === 0
          ? <p className="text-sm text-[var(--muted)]">{translateAdminText("Add a title to the catalogue first. Its knowledge documents will appear here after data is imported or added.")}</p>
          : <>
            <CatalogueTitlePicker
              titles={titles}
              selectedTitleId={selectedTitleId}
              label={translateAdminText("Search or choose a title")}
              resultsId="ai-library-management-title-results"
              onSelect={chooseTitle}
            />

            <div className="mt-2 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Knowledge documents")}</h4>
                    <p className="mt-1 text-xs text-[var(--muted)]"><AnimatedCount value={documents.length} /> {translateAdminText('saved document(s)')} · <AnimatedCount value={documents.filter((document) => document.status === 'approved').length} /> {translateAdminText('approved')}</p>
                  </div>
                </div>
                {loadingDocuments
                  ? <p className="text-sm text-[var(--muted)]">{translateAdminText("Loading saved documents…")}</p>
                  : documents.length === 0
                    ? <p className="rounded-xl border border-dashed border-[var(--line)] p-5 text-sm text-[var(--muted)]">{translateAdminText("No AI documents for this title yet.")}</p>
                    : documents.map((document) => <article key={document.id} className="ai-knowledge-card rounded-xl border border-[var(--line)] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text)]">{document.document_title || translateAdminText(document.document_type)}</p>
                          <p className="mt-1 text-xs text-[var(--muted)]">{translateAdminText(document.document_type)} · {document.language_code.toUpperCase()} · {document.source_name}</p>
                          <p className="mt-2 line-clamp-3 text-xs leading-5 text-[var(--muted)]">{document.content}</p>
                          <span className={document.status === 'approved' ? 'mt-3 inline-flex rounded-full border border-emerald-500/30 px-2.5 py-1 text-[10px] text-emerald-500' : 'mt-3 inline-flex rounded-full border border-amber-500/30 px-2.5 py-1 text-[10px] text-amber-500'}>{translateAdminText(document.status)}</span>
                        </div>
                        <div className="flex shrink-0 flex-col gap-2">
                          <button type="button" onClick={() => editDocument(document)} className="admin-secondary">{translateAdminText("Edit")}</button>
                          <button type="button" onClick={() => void deleteDocument(document.id)} className="admin-secondary">{translateAdminText("Delete")}</button>
                        </div>
                      </div>
                    </article>)}
              </div>

              <div ref={draftCardRef} id="ai-library-draft-card" tabIndex={-1} className="ai-library-draft-card admin-panel h-fit space-y-4">
                <div><h4 className="font-serif text-xl text-[var(--text)]">{draft.id ? translateAdminText('Edit knowledge') : translateAdminText('Add knowledge')}</h4><p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translateAdminText("Each saved document receives a browser-generated embedding. Use the same model for all indexed material.")}</p></div>
                <label className="admin-label">{translateAdminText("Document type")}
                  <select value={draft.document_type} onChange={(event) => updateDraft('document_type', event.target.value as AiDocumentType)} className="admin-field">
                    <option value="overview">{translateAdminText("Overview")}</option><option value="plot">{translateAdminText("Plot detail")}</option><option value="scene">{translateAdminText("Scene description")}</option><option value="character">{translateAdminText("Character")}</option><option value="theme">{translateAdminText("Theme")}</option><option value="setting">{translateAdminText("Setting")}</option><option value="cast">{translateAdminText("Cast detail")}</option><option value="other">{translateAdminText("Other facts")}</option>
                  </select>
                </label>
                <label className="admin-label">{translateAdminText("Language")}
                  <select value={draft.language_code} onChange={(event) => updateDraft('language_code', event.target.value as 'en' | 'fa')} className="admin-field"><option value="en">{translateAdminText("English")}</option><option value="fa">{translateAdminText("Persian")}</option></select>
                </label>
                <label className="admin-label">{translateAdminText("Document heading")}<input value={draft.document_title} onChange={(event) => updateDraft('document_title', event.target.value)} className="admin-field" placeholder={translateAdminText("e.g. The first contact scene")} /></label>
                <label className="admin-label">{translateAdminText("Content")}<textarea rows={8} value={draft.content} onChange={(event) => updateDraft('content', event.target.value)} className="admin-field" placeholder={translateAdminText("Describe the plot, scene, character, or other useful detail…")} /></label>
                <label className="admin-label">{translateAdminText("Source name")}<input value={draft.source_name} onChange={(event) => updateDraft('source_name', event.target.value)} className="admin-field" /></label>
                <label className="admin-label">{translateAdminText("Source URL")}<input type="url" value={draft.source_url ?? ''} onChange={(event) => updateDraft('source_url', event.target.value || null)} className="admin-field" placeholder={translateAdminText("https://…")} /></label>
                <label className="admin-label">{translateAdminText("Source licence")}<input value={draft.source_license} onChange={(event) => updateDraft('source_license', event.target.value)} className="admin-field" placeholder={translateAdminText("CC0, CC BY-SA 4.0, Original…")} /></label>
                <label className="admin-label">{translateAdminText("Attribution")}<textarea rows={2} value={draft.source_attribution} onChange={(event) => updateDraft('source_attribution', event.target.value)} className="admin-field" placeholder={translateAdminText("Attribution shown with public search results")} /></label>
                <p className="text-[11px] leading-5 text-[var(--muted)]">{translateAdminText("Wikidata structured data is CC0. Wikipedia and TVmaze content has attribution and share-alike requirements. External datasets and scraped page metadata must retain their source URL and be checked for reuse rights before approval.")}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={saving || !draft.content.trim()} onClick={() => void saveDocument('draft')} className="admin-secondary">{saving ? translateAdminText('Saving…') : translateAdminText('Save as draft')}</button>
                  <button type="button" onClick={startNewDocument} className="admin-secondary">{translateAdminText("New knowledge document")}</button>
                  <button type="button" disabled={saving || !draft.content.trim()} onClick={() => void saveDocument('approved')} className="admin-primary">{saving ? translateAdminText('Indexing…') : translateAdminText('Approve & index')}</button>
                </div>
              </div>
            </div>
          </>}
      </section>
    </section>
  )
}
