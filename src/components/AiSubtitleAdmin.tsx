import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { AI_EMBEDDING_MODEL, embedDocument } from '../lib/aiEmbeddings'
import { chunkSubtitleCues, parseSubtitleFile } from '../lib/subtitles'

type TitleOption = { id: string; title: string; kind: string; release_year: number | null }
type Track = {
  id: string
  title_id: string
  language_code: 'en' | 'fa'
  track_label: string
  file_name: string
  file_format: string
  storage_path: string
  source_name: string
  source_license: string
  season_number: number | null
  episode_number: number | null
  status: 'draft' | 'approved' | 'rejected'
  allow_ai: boolean
  allow_download: boolean
  cue_count: number
  created_at: string
}
type Props = { titles: TitleOption[] }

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
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const selectedTitle = titles.find((item) => item.id === titleId)

  async function loadTracks() {
    if (!supabase) return
    setLoading(true)
    const { data, error: queryError } = await supabase.from('ai_subtitle_tracks')
      .select('id,title_id,language_code,track_label,file_name,file_format,storage_path,source_name,source_license,season_number,episode_number,status,allow_ai,allow_download,cue_count,created_at')
      .order('created_at', { ascending: false })
      .limit(150)
    if (queryError) setError(queryError.message)
    else setTracks((data ?? []) as Track[])
    setLoading(false)
  }

  useEffect(() => { void loadTracks() }, [])

  async function uploadSubtitle() {
    if (!supabase || !selectedTitle || !file || saving) return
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
      const decoded = new TextDecoder('utf-8').decode(raw)
      const cues = parseSubtitleFile(decoded, format)
      const chunks = chunkSubtitleCues(cues)
      const trackId = crypto.randomUUID()
      const safeName = file.name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-150)
      storagePath = titleId + '/' + trackId + '/' + safeName
      const { error: uploadError } = await supabase.storage.from('glacier-subtitles').upload(storagePath, file, {
        upsert: false,
        contentType: format === 'vtt' ? 'text/vtt' : format === 'srt' ? 'application/x-subrip' : 'text/plain',
      })
      if (uploadError) throw uploadError

      const { error: insertError } = await supabase.from('ai_subtitle_tracks').insert({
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
        content_sha256: checksum,
        season_number: season ? Number(season) : null,
        episode_number: episode ? Number(episode) : null,
        status: 'draft',
        allow_ai: allowAi,
        allow_download: allowDownload,
        cue_count: cues.length,
      })
      if (insertError) throw insertError
      trackCreated = true

      let indexed = 0
      if (allowAi) {
        setMessage('Subtitle file saved. Generating timestamped AI chunks…')
        for (const chunk of chunks) {
          setMessage('Embedding subtitle chunk ' + (chunk.index + 1) + ' of ' + chunks.length + '…')
          const content = [
            selectedTitle.title,
            season ? 'Season ' + season + ', Episode ' + episode : '',
            language === 'fa' ? 'Persian dialogue' : 'English dialogue',
            'Timestamp ' + formatTimestamp(chunk.startMs) + '–' + formatTimestamp(chunk.endMs) + '.',
            chunk.text,
          ].filter(Boolean).join('\n')
          const embedding = await embedDocument(content)
          const { error: documentError } = await supabase.from('ai_title_documents').insert({
            title_id: titleId,
            document_type: 'scene',
            document_title: (label.trim() || file.name) + ' · ' + (season ? 'S' + season + 'E' + episode + ' · ' : '') + formatTimestamp(chunk.startMs),
            content,
            language_code: language,
            source_name: sourceName.trim() || 'Subtitle track',
            source_url: sourceUrl.trim() || null,
            source_license: license.trim() || 'Unverified — administrator review required',
            source_attribution: attribution.trim(),
            source_external_id: 'subtitle:' + trackId + ':' + chunk.index,
            status: 'draft',
            embedding,
            embedding_model: AI_EMBEDDING_MODEL,
            updated_at: new Date().toISOString(),
          })
          if (documentError) throw documentError
          indexed += 1
        }
      }
      setMessage('Saved the subtitle track as a draft (' + cues.length + ' cues). ' + (allowAi ? indexed + ' timestamped AI chunks were also saved as drafts.' : 'AI indexing was not requested.'))
      setFile(null)
      setLabel(''); setSourceUrl(''); setAttribution(''); setSeason(''); setEpisode('')
      await loadTracks()
    } catch (uploadError) {
      if (storagePath && !trackCreated) {
        await supabase.storage.from('glacier-subtitles').remove([storagePath])
      }
      setError(uploadError instanceof Error ? uploadError.message : 'The subtitle file could not be saved.')
      setMessage('')
    } finally {
      setSaving(false)
    }
  }

  async function setTrackStatus(track: Track, status: Track['status']) {
    if (!supabase) return
    setError(''); setMessage('')
    const { error: updateError } = await supabase.from('ai_subtitle_tracks').update({ status }).eq('id', track.id)
    if (updateError) setError(updateError.message)
    else { setMessage('Track status updated.'); await loadTracks() }
  }

  async function deleteTrack(track: Track) {
    if (!supabase || !window.confirm('Delete this subtitle track and its original file? AI documents already created from it are separate and will not be deleted.')) return
    const { error: storageError } = await supabase.storage.from('glacier-subtitles').remove([track.storage_path])
    const { error: rowError } = await supabase.from('ai_subtitle_tracks').delete().eq('id', track.id)
    if (rowError) setError(rowError.message)
    else {
      if (storageError) setError('Track row deleted, but storage cleanup failed: ' + storageError.message)
      else setMessage('Subtitle track deleted. AI documents remain unchanged.')
      await loadTracks()
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-4 sm:p-5">
      <div>
        <h3 className="font-serif text-xl text-[var(--text)]">Subtitle library</h3>
        <p className="mt-1 max-w-3xl text-xs leading-5 text-[var(--muted)]">Attach original SRT, VTT, ASS or SSA tracks to a movie or a specific series episode. AI indexing and visitor downloads are separate permissions. Every upload starts private and unapproved.</p>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <label className="admin-label md:col-span-2">Catalogue title
          <select value={titleId} onChange={(event) => setTitleId(event.target.value)} className="admin-field mt-2">
            <option value="">Choose a title…</option>
            {titles.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.kind} · {item.release_year ?? 'Year unknown'}</option>)}
          </select>
        </label>
        <label className="admin-label">Language
          <select value={language} onChange={(event) => setLanguage(event.target.value as 'en' | 'fa')} className="admin-field mt-2"><option value="fa">Persian</option><option value="en">English</option></select>
        </label>
        <label className="admin-label">Track label
          <input value={label} onChange={(event) => setLabel(event.target.value)} className="admin-field mt-2" placeholder="e.g. Persian release subtitles" />
        </label>
        {selectedTitle?.kind === 'series' && <>
          <label className="admin-label">Season number<input type="number" min="1" value={season} onChange={(event) => setSeason(event.target.value)} className="admin-field mt-2" /></label>
          <label className="admin-label">Episode number<input type="number" min="1" value={episode} onChange={(event) => setEpisode(event.target.value)} className="admin-field mt-2" /></label>
        </>}
        <label className="admin-label">Subtitle file
          <input type="file" accept=".srt,.vtt,.ass,.ssa" onChange={(event) => setFile(event.target.files?.[0] ?? null)} className="admin-field mt-2" />
        </label>
        <label className="admin-label">Source name<input value={sourceName} onChange={(event) => setSourceName(event.target.value)} className="admin-field mt-2" /></label>
        <label className="admin-label">Source URL<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} className="admin-field mt-2" placeholder="https://…" /></label>
        <label className="admin-label">Licence / permission basis<input value={license} onChange={(event) => setLicense(event.target.value)} className="admin-field mt-2" /></label>
        <label className="admin-label md:col-span-2">Attribution<textarea rows={2} value={attribution} onChange={(event) => setAttribution(event.target.value)} className="admin-field mt-2" placeholder="Required credit or source notice…" /></label>
      </div>
      <div className="mt-4 grid gap-3 rounded-xl border border-[var(--line)] p-4 sm:grid-cols-2">
        <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"><input type="checkbox" checked={allowAi} onChange={(event) => setAllowAi(event.target.checked)} className="mt-0.5" /><span><strong>Permit AI processing</strong><br /><span className="text-[var(--muted)]">Generate timestamped dialogue chunks and semantic embeddings. They remain drafts until approved in the AI knowledge list.</span></span></label>
        <label className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"><input type="checkbox" checked={allowDownload} onChange={(event) => setAllowDownload(event.target.checked)} className="mt-0.5" /><span><strong>Permit visitor downloads</strong><br /><span className="text-[var(--muted)]">Makes the original file eligible for download only after this track is approved.</span></span></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!titleId || !file || saving} onClick={() => void uploadSubtitle()} className="admin-primary disabled:opacity-50">{saving ? 'Processing…' : 'Upload subtitle track'}</button>
        <span className="text-xs text-[var(--muted)]">Maximum 25 MB per track · UTF-8 text · AI_EMBEDDING_MODEL</span>
      </div>
      {message && <p className="mt-3 text-xs text-emerald-500">{message}</p>}
      {error && <p className="mt-3 text-xs text-rose-500">{error}</p>}
      <div className="mt-7">
        <div className="flex items-center justify-between gap-3"><h4 className="text-sm font-semibold text-[var(--text)]">Uploaded tracks</h4><button type="button" onClick={() => void loadTracks()} className="text-xs text-[var(--accent)] underline">Refresh</button></div>
        {loading ? <p className="mt-3 text-xs text-[var(--muted)]">Loading tracks…</p> : tracks.length === 0 ? <p className="mt-3 rounded-xl border border-dashed border-[var(--line)] p-4 text-xs text-[var(--muted)]">No subtitle tracks have been uploaded.</p> : <div className="mt-3 space-y-2">
          {tracks.map((track) => {
            const item = titles.find((candidate) => candidate.id === track.title_id)
            return <article key={track.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] p-3">
              <div className="min-w-0"><p className="text-sm font-medium text-[var(--text)]">{item?.title ?? 'Unknown title'} · {track.language_code.toUpperCase()} · {track.track_label || track.file_name}</p><p className="mt-1 text-[10px] text-[var(--muted)]">{track.season_number ? 'S' + track.season_number + ' E' + track.episode_number + ' · ' : ''}{track.cue_count} cues · {track.source_name} · AI: {track.allow_ai ? 'yes' : 'no'} · Download: {track.allow_download ? 'yes' : 'no'}</p><span className="mt-2 inline-flex rounded-full border border-[var(--line)] px-2 py-1 text-[10px] text-[var(--muted)]">{track.status}</span></div>
              <div className="flex flex-wrap gap-2">
                {track.status !== 'approved' && <button type="button" onClick={() => void setTrackStatus(track, 'approved')} className="admin-secondary">Approve track</button>}
                {track.status !== 'rejected' && <button type="button" onClick={() => void setTrackStatus(track, 'rejected')} className="admin-secondary">Reject</button>}
                {track.status !== 'draft' && <button type="button" onClick={() => void setTrackStatus(track, 'draft')} className="admin-secondary">Return to draft</button>}
                <button type="button" onClick={() => void deleteTrack(track)} className="admin-secondary">Delete</button>
              </div>
            </article>
          })}
        </div>}
      </div>
    </section>
  )
}
