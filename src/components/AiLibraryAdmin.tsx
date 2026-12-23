import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCurrentLocale } from '../lib/i18n'
import { AI_EMBEDDING_MODEL, embedDocument } from '../lib/aiEmbeddings'
import { importKnowledgeSource, searchKnowledgeSources, type KnowledgeSourceHit } from '../lib/aiKnowledgeSources'

type AiDocumentType = 'overview' | 'plot' | 'scene' | 'character' | 'theme' | 'setting' | 'cast' | 'other'
type AiDocumentStatus = 'draft' | 'approved'
type TitleOption = { id: string; title: string; kind: string; release_year: number | null }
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
type Draft = Omit<AiDocument, 'id' | 'title_id' | 'created_at' | 'embedding_model'> & { id?: string }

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
  status: 'draft',
}

export default function AiLibraryAdmin() {
  const [titles, setTitles] = useState<TitleOption[]>([])
  const [selectedTitleId, setSelectedTitleId] = useState('')
  const [documents, setDocuments] = useState<AiDocument[]>([])
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [searchText, setSearchText] = useState('')
  const [sourceQuery, setSourceQuery] = useState('')
  const [sourceHits, setSourceHits] = useState<KnowledgeSourceHit[]>([])
  const [loadingTitles, setLoadingTitles] = useState(true)
  const [loadingDocuments, setLoadingDocuments] = useState(false)
  const [searchingSources, setSearchingSources] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const selectedTitle = useMemo(() => titles.find((title) => title.id === selectedTitleId), [titles, selectedTitleId])
  const filteredTitles = useMemo(() => {
    const query = searchText.trim().toLocaleLowerCase()
    return titles.filter((title) => !query || (title.title + ' ' + title.kind + ' ' + (title.release_year ?? '')).toLocaleLowerCase().includes(query))
  }, [titles, searchText])

  useEffect(() => {
    const client = supabase
    if (!client) {
      setLoadingTitles(false)
      setError('Supabase is not configured for this deployment.')
      return
    }

    let active = true
    void client.from('titles').select('id,title,kind,release_year').order('title', { ascending: true })
      .then(({ data, error: queryError }) => {
        if (!active) return
        if (queryError) setError(queryError.message)
        else {
          const rows = (data ?? []) as TitleOption[]
          setTitles(rows)
          if (rows[0]) {
            setSelectedTitleId(rows[0].id)
            setSourceQuery(rows[0].title)
          }
        }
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
    void client.from('ai_title_documents')
      .select('id,title_id,document_type,document_title,content,language_code,source_name,source_url,source_license,source_attribution,source_external_id,status,embedding_model,created_at')
      .eq('title_id', selectedTitleId)
      .order('created_at', { ascending: false })
      .then(({ data, error: queryError }) => {
        if (!active) return
        if (queryError) setError(queryError.message)
        else setDocuments((data ?? []) as AiDocument[])
      }).finally(() => { if (active) setLoadingDocuments(false) })
    return () => { active = false }
  }, [selectedTitleId])

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function startNewDocument() {
    setDraft({ ...emptyDraft, language_code: getCurrentLocale() })
    setNotice('')
    setError('')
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
      status: document.status,
    })
    setNotice('')
    setError('')
  }

  async function findSources() {
    if (!selectedTitle) return
    setSearchingSources(true)
    setNotice('')
    setError('')
    try {
      const query = sourceQuery.trim() || selectedTitle.title
      // Search both supported languages so administrators can enrich a title
      // with English and Persian source material from the same catalogue entry.
      const languageResults = await Promise.allSettled([
        searchKnowledgeSources(query, 'en', { includeTvmaze: selectedTitle.kind === 'series' }),
        searchKnowledgeSources(query, 'fa'),
      ])
      const hits = languageResults.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
      const uniqueHits = [...new Map(hits.map((hit) => [hit.provider + ':' + hit.language + ':' + hit.id, hit])).values()]
      setSourceHits(uniqueHits)
      if (uniqueHits.length === 0) {
        const failures = languageResults.flatMap((result) => result.status === 'rejected' ? [result.reason instanceof Error ? result.reason.message : 'A public source failed.'] : [])
        setNotice(failures.length ? failures.join(' · ') : 'No matching Wikipedia or Wikidata records were found. You can still add information manually.')
      }
    } catch (sourceError) {
      setError(sourceError instanceof Error ? sourceError.message : 'Free knowledge sources could not be searched.')
    } finally {
      setSearchingSources(false)
    }
  }

  async function useSource(hit: KnowledgeSourceHit) {
    setError('')
    setNotice('Importing and checking the source…')
    try {
      const imported = await importKnowledgeSource(hit)
      setDraft((current) => ({
        ...current,
        document_type: hit.provider === 'wikidata' ? 'other' : hit.provider === 'tvmaze' ? 'plot' : 'overview',
        document_title: hit.title,
        content: imported.content,
        language_code: hit.language,
        source_name: imported.source_name,
        source_url: imported.source_url,
        source_license: imported.source_license,
        source_attribution: imported.source_attribution,
        source_external_id: imported.source_external_id,
        status: 'draft',
      }))
      setNotice('Source content loaded as a draft. Review it before publishing.')
    } catch (sourceError) {
      setError(sourceError instanceof Error ? sourceError.message : 'The source could not be imported.')
      setNotice('')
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

      const { error: saveError } = await client.from('ai_title_documents').upsert(payload)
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

  if (loadingTitles) return <section className="admin-panel mt-7"><p className="text-sm text-[var(--muted)]">Loading catalogue titles…</p></section>

  return (
    <section className="mt-7 space-y-6">
      <div className="admin-panel">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl text-[var(--text)]">AI Library</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">Build searchable knowledge for plot, scenes, characters, themes, and settings. Imported material is saved as a draft until you approve it.</p>
          </div>
          <span className="rounded-full border border-[var(--line)] px-3 py-1 text-xs text-[var(--muted)]">384-dimensional · {AI_EMBEDDING_MODEL}</span>
        </div>
        {error && <p role="alert" className="mt-4 rounded-lg border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-5 text-[var(--muted)]">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--page)] p-3 text-xs leading-5 text-[var(--muted)]">{notice}</p>}
        {titles.length === 0
          ? <p className="mt-5 text-sm text-[var(--muted)]">No catalogue titles are available yet.</p>
          : <>
            <div className="mt-5 grid gap-3 md:grid-cols-[1fr_1.5fr]">
              <label className="admin-label">Find a catalogue title
                <input value={searchText} onChange={(event) => setSearchText(event.target.value)} className="admin-field mt-2" placeholder="Search title, category or year" />
              </label>
              <label className="admin-label">Selected title
                <select value={selectedTitleId} onChange={(event) => { setSelectedTitleId(event.target.value); setSourceQuery(titles.find((title) => title.id === event.target.value)?.title ?? ''); setSourceHits([]); startNewDocument() }} className="admin-field mt-2">
                  {filteredTitles.map((title) => <option key={title.id} value={title.id}>{title.title} · {title.kind} · {title.release_year ?? '—'}</option>)}
                </select>
              </label>
            </div>
            <div className="mt-5 grid gap-3 md:grid-cols-[1fr_auto] md:items-end">
              <label className="admin-label">Search public knowledge sources
                <input value={sourceQuery} onChange={(event) => setSourceQuery(event.target.value)} className="admin-field mt-2" placeholder={selectedTitle?.title ?? 'Enter a movie or series title'} />
              </label>
              <button type="button" disabled={!selectedTitle || searchingSources} onClick={() => void findSources()} className="admin-secondary">{searchingSources ? 'Searching English and Persian sources…' : 'Find free source material'}</button>
              <button type="button" onClick={startNewDocument} className="admin-secondary">New knowledge document</button>
              <span className="text-xs text-[var(--muted)]">{documents.length} saved document(s) · {documents.filter((document) => document.status === 'approved').length} approved</span>
            </div>
            {sourceHits.length > 0 && <div className="mt-5 space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text)]">Public source matches</h3>
              {sourceHits.map((hit) => <div key={hit.provider + ':' + hit.id} className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--text)]">{hit.title} <span className="text-[10px] uppercase text-[var(--accent)]">{hit.provider}</span></p>
                  {hit.description && <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{hit.description}</p>}
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-[var(--muted)]">{hit.language.toUpperCase()} language</p>
                  <a href={hit.url} target="_blank" rel="noreferrer" className="mt-1 inline-block break-all text-[10px] text-[var(--accent)] underline">{hit.url}</a>
                </div>
                <button type="button" onClick={() => void useSource(hit)} className="admin-secondary shrink-0">Load as draft</button>
              </div>)}
            </div>}
            <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
              <div className="space-y-3">
                <h3 className="font-serif text-xl text-[var(--text)]">Knowledge documents</h3>
                {loadingDocuments
                  ? <p className="text-sm text-[var(--muted)]">Loading saved documents…</p>
                  : documents.length === 0
                    ? <p className="rounded-xl border border-dashed border-[var(--line)] p-5 text-sm text-[var(--muted)]">No AI documents for this title yet.</p>
                    : documents.map((document) => <article key={document.id} className="rounded-xl border border-[var(--line)] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-[var(--text)]">{document.document_title || document.document_type}</p>
                          <p className="mt-1 text-xs text-[var(--muted)]">{document.document_type} · {document.language_code.toUpperCase()} · {document.source_name}</p>
                          <p className="mt-2 line-clamp-3 text-xs leading-5 text-[var(--muted)]">{document.content}</p>
                          <span className={document.status === 'approved' ? 'mt-3 inline-flex rounded-full border border-emerald-500/30 px-2.5 py-1 text-[10px] text-emerald-500' : 'mt-3 inline-flex rounded-full border border-amber-500/30 px-2.5 py-1 text-[10px] text-amber-500'}>{document.status}</span>
                        </div>
                        <div className="flex shrink-0 flex-col gap-2">
                          <button type="button" onClick={() => editDocument(document)} className="admin-secondary">Edit</button>
                          <button type="button" onClick={() => void deleteDocument(document.id)} className="admin-secondary">Delete</button>
                        </div>
                      </div>
                    </article>)}
              </div>

              <div className="admin-panel h-fit space-y-4">
                <div><h3 className="font-serif text-xl text-[var(--text)]">{draft.id ? 'Edit knowledge' : 'Add knowledge'}</h3><p className="mt-1 text-xs leading-5 text-[var(--muted)]">Each saved document receives a browser-generated embedding. Use the same model for all indexed material.</p></div>
                <label className="admin-label">Document type
                  <select value={draft.document_type} onChange={(event) => updateDraft('document_type', event.target.value as AiDocumentType)} className="admin-field">
                    <option value="overview">Overview</option><option value="plot">Plot detail</option><option value="scene">Scene description</option><option value="character">Character</option><option value="theme">Theme</option><option value="setting">Setting</option><option value="cast">Cast detail</option><option value="other">Other facts</option>
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="admin-label">Language
                    <select value={draft.language_code} onChange={(event) => updateDraft('language_code', event.target.value as 'en' | 'fa')} className="admin-field"><option value="en">English</option><option value="fa">Persian</option></select>
                  </label>
                  <label className="admin-label">Publication status
                    <select value={draft.status} onChange={(event) => updateDraft('status', event.target.value as AiDocumentStatus)} className="admin-field"><option value="draft">Draft</option><option value="approved">Approved</option></select>
                  </label>
                </div>
                <label className="admin-label">Document heading<input value={draft.document_title} onChange={(event) => updateDraft('document_title', event.target.value)} className="admin-field" placeholder="e.g. The first contact scene" /></label>
                <label className="admin-label">Content<textarea rows={8} value={draft.content} onChange={(event) => updateDraft('content', event.target.value)} className="admin-field" placeholder="Describe the plot, scene, character, or other useful detail…" /></label>
                <label className="admin-label">Source name<input value={draft.source_name} onChange={(event) => updateDraft('source_name', event.target.value)} className="admin-field" /></label>
                <label className="admin-label">Source URL<input type="url" value={draft.source_url ?? ''} onChange={(event) => updateDraft('source_url', event.target.value || null)} className="admin-field" placeholder="https://…" /></label>
                <label className="admin-label">Source licence<input value={draft.source_license} onChange={(event) => updateDraft('source_license', event.target.value)} className="admin-field" placeholder="CC0, CC BY-SA 4.0, Original…" /></label>
                <label className="admin-label">Attribution<textarea rows={2} value={draft.source_attribution} onChange={(event) => updateDraft('source_attribution', event.target.value)} className="admin-field" placeholder="Attribution shown with public search results" /></label>
                <p className="text-[11px] leading-5 text-[var(--muted)]">Wikidata structured data is CC0. Wikipedia article text is CC BY-SA 4.0 and requires attribution and share-alike treatment. Verify every source before approval.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={saving || !draft.content.trim()} onClick={() => void saveDocument('draft')} className="admin-secondary">{saving ? 'Saving…' : 'Save as draft'}</button>
                  <button type="button" disabled={saving || !draft.content.trim()} onClick={() => void saveDocument('approved')} className="admin-primary">{saving ? 'Indexing…' : 'Approve & index'}</button>
                </div>
              </div>
            </div>
          </>}
      </div>
    </section>
  )
}
