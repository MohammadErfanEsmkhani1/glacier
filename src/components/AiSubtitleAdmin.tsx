import AnimatedCount, { AnimatedCountText } from './AnimatedCount'
import { translateAdminText } from '../lib/adminI18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { normalizeSearchText, type CatalogTitle } from '../lib/catalog'
import { supabase } from '../lib/supabase'
import { AI_EMBEDDING_MODEL, embedDocument } from '../lib/aiEmbeddings'
import { chunkSubtitleCues, parseSubtitleFile } from '../lib/subtitles'

type Track = {
  id: string
  title_id: string
  language_code: 'en' | 'fa'
  track_label: string
  file_name: string
  file_format: string
  storage_path: string
  source_name: string
  source_url: string | null
  source_license: string
  source_attribution: string
  season_number: number | null
  episode_number: number | null
  status: 'draft' | 'approved' | 'rejected'
  allow_ai: boolean
  allow_download: boolean
  cue_count: number
  created_at: string
}
type PermissionEdit = { allowAi: boolean; allowDownload: boolean }
type Props = { titles: CatalogTitle[] }

const formatOf = (fileName: string) => fileName.split('.').pop()?.toLowerCase() ?? ''
const allowedFormats = ['srt', 'vtt', 'ass', 'ssa']

function formatTimestamp(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':')
}

export default function AiSubtitleAdmin({ titles }: Props) {
  const [titleId, setTitleId] = useState('')
  const [titleSearch, setTitleSearch] = useState('')
  const [titleSearchOpen, setTitleSearchOpen] = useState(false)
  const titlePickerRef = useRef<HTMLDivElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [language, setLanguage] = useState<'en' | 'fa'>('fa')
  const [label, setLabel] = useState('')
  const [season, setSeason] = useState('')
  const [episode, setEpisode] = useState('')
  const [sourceName, setSourceName] = useState('Manual subtitle upload')
  const [sourceUrl, setSourceUrl] = useState('')
  const [license, setLicense] = useState('Unverified — administrator review required')
  const [attribution, setAttribution] = useState('')
  const [allowAi, setAllowAi] = useState(false)
  const [allowDownload, setAllowDownload] = useState(false)
  const [tracks, setTracks] = useState<Track[]>([])
  const [permissionEdits, setPermissionEdits] = useState<Record<string, PermissionEdit>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [updatingTrackId, setUpdatingTrackId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const selectedTitle = titles.find((item) => item.id === titleId)
  const filteredTitles = useMemo(() => {
    const query = normalizeSearchText(titleSearch)
    return titles.filter((item) => !query || normalizeSearchText([
      item.title,
      item.persianTitle,
      item.year,
      item.genre,
    ].join(' ')).includes(query))
  }, [titles, titleSearch])

  useEffect(() => {
    if (!titleSearchOpen) return
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (titlePickerRef.current && !titlePickerRef.current.contains(event.target as Node)) {
        setTitleSearchOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointerDown)
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown)
  }, [titleSearchOpen])

  function chooseTitle(nextTitleId: string) {
    setTitleId(nextTitleId)
    setTitleSearch('')
    setTitleSearchOpen(false)
    setSeason('')
    setEpisode('')
    setMessage('')
    setError('')
  }

  async function loadTracks() {
    const client = supabase
    if (!client) return
    setLoading(true)
    const { data, error: queryError } = await client.from('ai_subtitle_tracks')
      .select('id,title_id,language_code,track_label,file_name,file_format,storage_path,source_name,source_url,source_license,source_attribution,season_number,episode_number,status,allow_ai,allow_download,cue_count,created_at')
      .order('created_at', { ascending: false })
      .limit(150)
    if (queryError) {
      setError(queryError.message)
    } else {
      const rows = (data ?? []) as Track[]
      setTracks(rows)
      setPermissionEdits(Object.fromEntries(rows.map((track) => [track.id, {
        allowAi: track.allow_ai,
        allowDownload: track.allow_download,
      }])))
    }
    setLoading(false)
  }

  useEffect(() => { void loadTracks() }, [])

  async function ensureAiDocuments(track: Track, reportProgress?: (text: string) => void) {
    const client = supabase
    if (!client) throw new Error('Supabase is not configured.')
    const { data: storedFile, error: downloadError } = await client.storage
      .from('glacier-subtitles')
      .download(track.storage_path)
    if (downloadError || !storedFile) throw downloadError ?? new Error('The original subtitle file could not be read.')

    const cues = parseSubtitleFile(await storedFile.text(), track.file_format)
    const chunks = chunkSubtitleCues(cues)
    const { data: existingRows, error: existingError } = await client.from('ai_title_documents')
      .select('source_external_id')
      .eq('title_id', track.title_id)
      .eq('document_type', 'scene')
      .like('source_external_id', 'subtitle:' + track.id + ':%')
    if (existingError) throw existingError

    const existingIds = new Set((existingRows ?? []).map((row) => row.source_external_id).filter(Boolean))
    const title = titles.find((item) => item.id === track.title_id)
    if (!title) throw new Error('The linked catalogue title could not be found. Refresh the AI Library and retry.')

    let added = 0
    for (const chunk of chunks) {
      const externalId = 'subtitle:' + track.id + ':' + chunk.index
      if (existingIds.has(externalId)) continue
      reportProgress?.('Embedding subtitle chunk ' + (chunk.index + 1) + ' of ' + chunks.length + '…')
      const content = [
        title.title,
        track.season_number ? 'Season ' + track.season_number + ', Episode ' + track.episode_number : '',
        track.language_code === 'fa' ? 'Persian dialogue' : 'English dialogue',
        'Timestamp ' + formatTimestamp(chunk.startMs) + '–' + formatTimestamp(chunk.endMs) + '.',
        chunk.text,
      ].filter(Boolean).join('\n')
      const embedding = await embedDocument(content)
      const { error: insertError } = await client.from('ai_title_documents').insert({
        title_id: track.title_id,
        document_type: 'scene',
        document_title: (track.track_label || track.file_name) + ' · ' + (track.season_number ? 'S' + track.season_number + 'E' + track.episode_number + ' · ' : '') + formatTimestamp(chunk.startMs),
        content,
        language_code: track.language_code,
        source_name: track.source_name || 'Subtitle track',
        source_url: track.source_url,
        source_license: track.source_license || 'Unverified — administrator review required',
        source_attribution: track.source_attribution || '',
        source_external_id: externalId,
        // The track-level trigger publishes these together when permission and approval allow it.
        status: track.allow_ai && track.status === 'approved' ? 'approved' : 'draft',
        embedding,
        embedding_model: AI_EMBEDDING_MODEL,
        updated_at: new Date().toISOString(),
      })
      if (insertError) throw insertError
      existingIds.add(externalId)
      added += 1
    }
    return { totalChunks: chunks.length, added }
  }

  async function uploadSubtitle() {
    const client = supabase
    if (!client || !selectedTitle || !file || saving) return
    const format = formatOf(file.name)
    if (!allowedFormats.includes(format)) { setError('Choose an SRT, VTT, ASS, or SSA file.'); return }
    if (file.size > 25 * 1024 * 1024) { setError('Subtitle files must be smaller than 25 MB.'); return }
    if (selectedTitle.kind === 'series' && (!season || !episode || Number(season) < 1 || Number(episode) < 1)) {
      setError('For a series, enter the season and episode number so the track is attached to the correct episode.')
      return
    }
    setSaving(true); setError(''); setMessage('Reading and parsing the subtitle file…')
    let storagePath = ''
    let trackCreated = false
    try {
      const raw = await file.arrayBuffer()
      const digest = await crypto.subtle.digest('SHA-256', raw)
      const checksum = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
      const cues = parseSubtitleFile(new TextDecoder('utf-8').decode(raw), format)
      const trackId = crypto.randomUUID()
      const safeName = file.name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-150)
      storagePath = titleId + '/' + trackId + '/' + safeName
      const { error: uploadError } = await client.storage.from('glacier-subtitles').upload(storagePath, file, {
        upsert: false,
        contentType: format === 'vtt' ? 'text/vtt' : format === 'srt' ? 'application/x-subrip' : 'text/plain',
      })
      if (uploadError) throw uploadError

      const newTrack: Track = {
        id: trackId,
        title_id: titleId,
        language_code: language,
        track_label: label.trim() || (language === 'fa' ? 'Persian subtitles' : 'English subtitles'),
        file_name: file.name,
        file_format: format,
        storage_path: storagePath,
        source_name: sourceName.trim() || 'Manual subtitle upload',
        source_url: sourceUrl.trim() || null,
        source_license: license.trim() || 'Unverified — administrator review required',
        source_attribution: attribution.trim(),
        season_number: season ? Number(season) : null,
        episode_number: episode ? Number(episode) : null,
        status: 'draft',
        allow_ai: allowAi,
        allow_download: allowDownload,
        cue_count: cues.length,
        created_at: new Date().toISOString(),
      }
      const { error: insertError } = await client.from('ai_subtitle_tracks').insert({
        ...newTrack,
        content_sha256: checksum,
      })
      if (insertError) throw insertError
      trackCreated = true

      let indexed = 0
      if (allowAi) {
        setMessage('Subtitle file saved. Preparing timestamped AI chunks…')
        const result = await ensureAiDocuments(newTrack, setMessage)
        indexed = result.added
      }
      setMessage('Saved the subtitle track as a draft (' + cues.length + ' cues). ' + (allowAi ? indexed + ' new AI chunks were created as drafts; approving the track will approve them all together.' : 'AI processing is currently disabled; you can enable it later.'))
      setFile(null)
      setLabel(''); setSourceUrl(''); setAttribution(''); setSeason(''); setEpisode('')
      await loadTracks()
    } catch (uploadError) {
      if (storagePath && !trackCreated) {
        await client.storage.from('glacier-subtitles').remove([storagePath])
      }
      setError(uploadError instanceof Error ? uploadError.message : 'The subtitle file could not be saved.')
      setMessage(trackCreated ? 'The track and original file are saved. You can retry AI indexing using its permission controls below.' : '')
      await loadTracks()
    } finally {
      setSaving(false)
    }
  }

  function editPermissions(track: Track, change: Partial<PermissionEdit>) {
    setPermissionEdits((current) => ({
      ...current,
      [track.id]: {
        allowAi: current[track.id]?.allowAi ?? track.allow_ai,
        allowDownload: current[track.id]?.allowDownload ?? track.allow_download,
        ...change,
      },
    }))
  }

  async function saveTrackPermissions(track: Track) {
    const client = supabase
    if (!client || updatingTrackId) return
    const next = permissionEdits[track.id] ?? { allowAi: track.allow_ai, allowDownload: track.allow_download }
    setUpdatingTrackId(track.id); setError(''); setMessage('')
    try {
      // Generate any missing chunks before enabling the permission. Existing chunks are detected by stable IDs.
      if (next.allowAi) {
        setMessage('Checking and indexing missing subtitle chunks…')
        const result = await ensureAiDocuments(track, setMessage)
        if (result.added > 0) setMessage('Created ' + result.added + ' missing AI chunk(s). Saving permissions…')
      }
      const { error: updateError } = await client.from('ai_subtitle_tracks')
        .update({ allow_ai: next.allowAi, allow_download: next.allowDownload })
        .eq('id', track.id)
      if (updateError) throw updateError
      setMessage('Permissions saved. ' + (next.allowAi ? 'The AI chunks follow this track’s approval status.' : 'AI chunks are now hidden from AI search; they are retained as drafts and can be re-enabled later.'))
      await loadTracks()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The subtitle permissions could not be saved.')
    } finally {
      setUpdatingTrackId('')
    }
  }

  async function setTrackStatus(track: Track, status: Track['status']) {
    const client = supabase
    if (!client || updatingTrackId) return
    setUpdatingTrackId(track.id); setError(''); setMessage('')
    try {
      if (status === 'approved' && track.allow_ai) {
        setMessage('Checking that all AI chunks exist before approval…')
        await ensureAiDocuments(track, setMessage)
      }
      const { error: updateError } = await client.from('ai_subtitle_tracks').update({ status }).eq('id', track.id)
      if (updateError) throw updateError
      const chunkMessage = track.allow_ai ? ' The track and all its AI chunks are approved together.' : ''
      setMessage('Track status updated.' + chunkMessage)
      await loadTracks()
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'The subtitle track could not be updated.')
    } finally {
      setUpdatingTrackId('')
    }
  }

  async function deleteTrack(track: Track) {
    const client = supabase
    if (!client || updatingTrackId || !window.confirm('Delete this subtitle track, its original file, and the AI chunks derived from it?')) return
    setUpdatingTrackId(track.id); setError(''); setMessage('')
    try {
      const { error: documentError } = await client.from('ai_title_documents').delete()
        .eq('title_id', track.title_id)
        .like('source_external_id', 'subtitle:' + track.id + ':%')
      if (documentError) throw documentError
      const { error: storageError } = await client.storage.from('glacier-subtitles').remove([track.storage_path])
      if (storageError) throw storageError
      const { error: rowError } = await client.from('ai_subtitle_tracks').delete().eq('id', track.id)
      if (rowError) throw rowError
      setMessage('Subtitle track and its derived AI chunks were deleted.')
      await loadTracks()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'The subtitle track could not be deleted.')
    } finally {
      setUpdatingTrackId('')
    }
  }

  return (
    <section className="mt-7">
      <header className="mb-6">
        <h2 className="font-serif text-2xl text-[var(--text)]">{translateAdminText("Subtitle library")}</h2>
        <p className="mt-2 max-w-xl text-sm leading-7 text-[var(--muted)]">{translateAdminText("Upload subtitle tracks and manage their AI processing and download permissions.")}</p>
      </header>
      {titles.length === 0 ? (
        <div className="admin-panel">
          <p className="text-sm text-[var(--muted)]">{translateAdminText("Add a title to the catalogue first.")}</p>
        </div>
      ) : (
        <div className="admin-panel">
          <div ref={titlePickerRef} className="relative w-full">
            <label className="admin-label">{translateAdminText("Search or choose a title")}
              <div className="admin-search-wrap mt-2">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="admin-search-icon"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
                <input
                  type="text"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={titleSearchOpen}
                  aria-controls="subtitle-title-results"
                  value={titleSearchOpen ? titleSearch : (selectedTitle?.title ?? '')}
                  onFocus={() => { setTitleSearch(selectedTitle?.title ?? ''); setTitleSearchOpen(true) }}
                  onChange={(event) => { setTitleSearch(event.target.value); setTitleSearchOpen(true) }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      setTitleSearchOpen(false)
                      event.preventDefault()
                    } else if (event.key === 'Enter' && titleSearchOpen && filteredTitles.length > 0) {
                      event.preventDefault()
                      chooseTitle(filteredTitles[0].id)
                    }
                  }}
                  className={selectedTitle && !titleSearchOpen ? "admin-field admin-search-field is-selected pr-14" : "admin-field admin-search-field pr-14"}
                  placeholder={translateAdminText("Type to search, or open to browse all titles")}
                />
                {titleSearchOpen && titleSearch.length > 0 && (
                  <button
                    type="button"
                    aria-label={translateAdminText("Clear title search")}
                    title={translateAdminText("Clear search")}
                    onClick={() => setTitleSearch('')}
                    className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/10 active:scale-95"
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="h-5 w-5"><path d="m18 6-12 12M6 6l12 12" /></svg>
                  </button>
                )}
              </div>
            </label>
            {titleSearchOpen && (
              <div id="subtitle-title-results" role="listbox" aria-label={translateAdminText("Matching titles")} className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 shadow-2xl">
                <p className="px-3 py-2 text-xs text-[var(--muted)]">
                  {titleSearch.trim()
                    ? filteredTitles.length === 0
                      ? translateAdminText('No matching titles')
                      : <AnimatedCountText text={translateAdminText('Matching titles count')} value={filteredTitles.length} />
                    : <AnimatedCountText text={translateAdminText('Browse all titles count')} value={titles.length} />}
                </p>
                {filteredTitles.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={item.id === titleId}
                    onClick={() => chooseTitle(item.id)}
                    className={item.id === titleId
                      ? 'flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--accent)] bg-[var(--surface)] p-3 text-left'
                      : 'flex w-full items-center justify-between gap-3 rounded-lg border border-transparent p-3 text-left transition hover:border-[var(--line)] hover:bg-[var(--surface)]'}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      {item.poster_url
                        ? <img src={item.poster_url} alt="" loading="lazy" className="h-12 w-8 shrink-0 rounded-md border border-[var(--line)] object-cover shadow-sm" />
                        : <span aria-hidden="true" className="flex h-12 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-[var(--page)] text-[var(--muted)]"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 3v18M16 3v18M4 8h4m8 0h4M4 16h4m8 0h4" /></svg></span>}
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-[var(--text)]">{item.title} <span className="text-xs text-[var(--muted)]">({item.year})</span></span>
                        <span className="mt-1 block text-xs text-[var(--muted)]">{item.kind === 'movie' ? translateAdminText('Movie') : translateAdminText('Series')} · {translateAdminText(item.genre || 'No genre set')}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-[var(--accent)]">{item.id === titleId ? translateAdminText('Selected') : translateAdminText('Select')}</span>
                  </button>
                ))}
                {filteredTitles.length === 0 && <p className="px-3 pb-3 text-sm text-[var(--muted)]">{translateAdminText("Try another title, release year, or genre.")}</p>}
              </div>
            )}
            {selectedTitle && <p className="mt-3 text-xs text-[var(--muted)]">{translateAdminText("Selected title:")} <span className="font-medium text-[var(--text)]">{selectedTitle.title} ({selectedTitle.year})</span> {translateAdminText("· Click the field to change it.")}</p>}
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-2">
            <label className="admin-label">{translateAdminText("Language")}
              <select value={language} onChange={(event) => setLanguage(event.target.value as 'en' | 'fa')} className="admin-field mt-2"><option value="fa">{translateAdminText("Persian")}</option><option value="en">{translateAdminText("English")}</option></select>
            </label>
            <label className="admin-label">{translateAdminText("Track label")}
              <input value={label} onChange={(event) => setLabel(event.target.value)} className="admin-field mt-2" placeholder={translateAdminText("e.g. Persian release subtitles")} />
            </label>
            {selectedTitle?.kind === 'series' && <>
              <label className="admin-label">{translateAdminText("Season number")}<input type="number" min="1" value={season} onChange={(event) => setSeason(event.target.value)} className="admin-field mt-2" /></label>
              <label className="admin-label">{translateAdminText("Episode number")}<input type="number" min="1" value={episode} onChange={(event) => setEpisode(event.target.value)} className="admin-field mt-2" /></label>
            </>}
            <label className="admin-label">{translateAdminText("Subtitle file")}
              <input type="file" accept=".srt,.vtt,.ass,.ssa" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="admin-field mt-2" />
            </label>
            <label className="admin-label">{translateAdminText("Source name")}<input value={sourceName} onChange={(event) => setSourceName(event.target.value)} className="admin-field mt-2" /></label>
            <label className="admin-label">{translateAdminText("Source URL")}<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} className="admin-field mt-2" placeholder={translateAdminText("https://…")} /></label>
            <label className="admin-label">{translateAdminText("Licence / permission basis")}<input value={license} onChange={(event) => setLicense(event.target.value)} className="admin-field mt-2" /></label>
            <label className="admin-label md:col-span-2">{translateAdminText("Attribution")}<textarea rows={2} value={attribution} onChange={(event) => setAttribution(event.target.value)} className="admin-field mt-2" placeholder={translateAdminText("Required credit or source notice…")} /></label>
          </div>
          <div className="mt-4 grid gap-3 rounded-xl border border-[var(--line)] p-4 sm:grid-cols-2">
            <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"><input type="checkbox" checked={allowAi} onChange={(event) => setAllowAi(event.target.checked)} className="mt-0.5" /><span><strong>{translateAdminText("Permit AI processing")}</strong><br /><span className="text-[var(--muted)]">{translateAdminText("Generate timestamped dialogue chunks. They are approved automatically with the subtitle track.")}</span></span></label>
            <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"><input type="checkbox" checked={allowDownload} onChange={(event) => setAllowDownload(event.target.checked)} className="mt-0.5" /><span><strong>{translateAdminText("Permit visitor downloads")}</strong><br /><span className="text-[var(--muted)]">{translateAdminText("Makes the original file eligible for download only after this track is approved.")}</span></span></label>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" disabled={!titleId || !file || saving} onClick={() => void uploadSubtitle()} className="admin-primary disabled:opacity-50">{saving ? translateAdminText('Processing…') : translateAdminText('Upload subtitle track')}</button>
            <span className="text-xs text-[var(--muted)]">{translateAdminText("Maximum 25 MB per track · UTF-8 text · multilingual-e5-small embeddings")}</span>
          </div>
          {message && <p role="status" className="mt-3 text-xs text-emerald-500">{translateAdminText(message)}</p>}
          {error && <p role="alert" className="mt-3 text-xs text-rose-500">{translateAdminText(error)}</p>}

          <div className="mt-7">
            <div className="flex items-center justify-between gap-3"><h3 className="font-serif text-xl text-[var(--text)]">{translateAdminText("Uploaded tracks")}</h3><button type="button" onClick={() => void loadTracks()} className="text-xs text-[var(--accent)] underline">{translateAdminText("Refresh")}</button></div>
            {loading ? <p className="mt-3 text-xs text-[var(--muted)]">{translateAdminText("Loading tracks…")}</p> : tracks.length === 0 ? <p className="mt-3 rounded-xl border border-dashed border-[var(--line)] p-4 text-xs text-[var(--muted)]">{translateAdminText("No subtitle tracks have been uploaded.")}</p> : <div className="mt-3 space-y-3">
              {tracks.map((track) => {
                const item = titles.find((candidate) => candidate.id === track.title_id)
                const permissions = permissionEdits[track.id] ?? { allowAi: track.allow_ai, allowDownload: track.allow_download }
                const permissionsChanged = permissions.allowAi !== track.allow_ai || permissions.allowDownload !== track.allow_download
                const busy = updatingTrackId === track.id
                return <article key={track.id} className="rounded-xl border border-[var(--line)] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0"><p className="text-sm font-medium text-[var(--text)]">{item?.title ?? translateAdminText('Unknown title')} · {track.language_code.toUpperCase()} · {track.track_label || track.file_name}</p><p className="mt-1 text-[10px] text-[var(--muted)]">{track.season_number ? translateAdminText('Season') + ' ' + track.season_number + ' · ' + translateAdminText('Episode') + ' ' + track.episode_number + ' · ' : ''}<AnimatedCount value={track.cue_count} /> {translateAdminText('cues')} · {track.source_name}</p><span className="mt-2 inline-flex rounded-full border border-[var(--line)] px-2 py-1 text-[10px] text-[var(--muted)]">{translateAdminText(track.status)}</span></div>
                    <div className="flex flex-wrap gap-2">
                      {track.status !== 'approved' && <button type="button" disabled={Boolean(updatingTrackId)} onClick={() => void setTrackStatus(track, 'approved')} className="admin-secondary disabled:opacity-50">{translateAdminText('Approve track')}{track.allow_ai ? translateAdminText(' + all AI chunks') : ''}</button>}
                      {track.status !== 'rejected' && <button type="button" disabled={Boolean(updatingTrackId)} onClick={() => void setTrackStatus(track, 'rejected')} className="admin-secondary disabled:opacity-50">{translateAdminText("Reject")}</button>}
                      {track.status !== 'draft' && <button type="button" disabled={Boolean(updatingTrackId)} onClick={() => void setTrackStatus(track, 'draft')} className="admin-secondary disabled:opacity-50">{translateAdminText("Return to draft")}</button>}
                      <button type="button" disabled={Boolean(updatingTrackId)} onClick={() => void deleteTrack(track)} className="admin-secondary disabled:opacity-50">{translateAdminText("Delete")}</button>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 rounded-lg bg-[var(--page)]/70 p-3 sm:grid-cols-2">
                    <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"><input type="checkbox" checked={permissions.allowAi} disabled={Boolean(updatingTrackId)} onChange={(event) => editPermissions(track, { allowAi: event.target.checked })} className="mt-0.5" /><span><strong>{translateAdminText("AI processing")}</strong><br /><span className="text-[var(--muted)]">{translateAdminText("Turn off to remove this track’s chunks from search. Turn on to create any missing chunks.")}</span></span></label>
                    <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"><input type="checkbox" checked={permissions.allowDownload} disabled={Boolean(updatingTrackId)} onChange={(event) => editPermissions(track, { allowDownload: event.target.checked })} className="mt-0.5" /><span><strong>{translateAdminText("Visitor downloads")}</strong><br /><span className="text-[var(--muted)]">{translateAdminText("Changes whether the original file can be downloaded after track approval.")}</span></span></label>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-[10px] text-[var(--muted)]">AI: {translateAdminText(track.allow_ai ? 'permitted' : 'off')} · {translateAdminText('Download')}: {translateAdminText(track.allow_download ? 'permitted' : 'off')}</span>
                    <button type="button" disabled={Boolean(updatingTrackId) || (!permissionsChanged && !permissions.allowAi)} onClick={() => void saveTrackPermissions(track)} className="admin-secondary disabled:opacity-50">{busy ? translateAdminText('Saving…') : permissions.allowAi && !permissionsChanged ? translateAdminText('Sync AI chunks') : translateAdminText('Save permissions')}</button>
                  </div>
                </article>
              })}
            </div>}
          </div>
        </div>
      )}
    </section>
  )
}