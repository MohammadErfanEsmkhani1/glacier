import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { findWikipediaSynopsisForTitle, searchWikipediaFromDescription } from '../lib/wikipedia'

type TitleOption = { id: string; title: string; release_year: number | null; kind: string; genre: string | null }
type DnaRecord = {
  title_id: string
  identity_summary_en: string
  identity_summary_fa: string
  mood_tags: string[]
  theme_tags: string[]
  emotional_tags: string[]
  story_tags: string[]
  visual_tags: string[]
  setting_tags: string[]
  character_tags: string[]
  scene_clues_en: string[]
  scene_clues_fa: string[]
  status: 'draft' | 'approved'
  source_summary_en: string
  source_page_title: string | null
  source_url: string | null
  source_provider: string | null
  source_retrieved_at: string | null
  source_attempted_at: string | null
  source_error: string | null
  generated_at: string
  reviewed_at: string | null
}

function normalizeAdminTitle(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function cleanWikipediaTitle(value: string) {
  return value
    .replace(/\s*\((?:\d{4}\s+)?(?:film|movie|television film|tv film|tv series|television series|series)\)\s*$/i, '')
    .trim()
}

type TagField = 'mood_tags' | 'theme_tags' | 'emotional_tags' | 'story_tags' | 'visual_tags' | 'setting_tags' | 'character_tags' | 'scene_clues_en' | 'scene_clues_fa'

const profileFields: Array<{ key: TagField; label: string }> = [
  { key: 'mood_tags', label: 'Moods' },
  { key: 'theme_tags', label: 'Themes' },
  { key: 'emotional_tags', label: 'Emotional impact' },
  { key: 'story_tags', label: 'Story patterns' },
  { key: 'visual_tags', label: 'Visual identity' },
  { key: 'setting_tags', label: 'Settings' },
  { key: 'character_tags', label: 'Character patterns' },
  { key: 'scene_clues_en', label: 'Remembered scene clues (English)' },
  { key: 'scene_clues_fa', label: 'Remembered scene clues (Persian)' },
]

const profileSelection = 'title_id,identity_summary_en,identity_summary_fa,mood_tags,theme_tags,emotional_tags,story_tags,visual_tags,setting_tags,character_tags,scene_clues_en,scene_clues_fa,source_summary_en,source_page_title,source_url,source_provider,source_retrieved_at,source_attempted_at,source_error,status,generated_at,reviewed_at'

export default function ExperienceDnaAdmin() {
  const [titles, setTitles] = useState<TitleOption[]>([])
  const [records, setRecords] = useState<DnaRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [importRemaining, setImportRemaining] = useState<number | null>(null)
  const [discoveryQuery, setDiscoveryQuery] = useState('')

  const loadData = async () => {
    if (!supabase) {
      setError('Supabase is not configured for this deployment.')
      setLoading(false)
      return
    }

    // Supabase's REST API returns a bounded page by default. Page through
    // both tables so large catalogues and their source-attempt records are not
    // silently truncated at the first 1,000 rows.
    const allTitles: TitleOption[] = []
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from('titles')
        .select('id,title,release_year,kind,genre')
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(offset, offset + 999)
      if (error) {
        setError('The Experience catalogue could not be loaded. ' + error.message)
        setLoading(false)
        return
      }
      const page = (data ?? []) as TitleOption[]
      allTitles.push(...page)
      if (page.length < 1000) break
    }

    const allRecords: DnaRecord[] = []
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from('title_dna')
        .select(profileSelection)
        .order('title_id', { ascending: true })
        .range(offset, offset + 999)
      if (error) {
        setError('The Experience database is not ready. Apply the Movie DNA migration before using this panel. ' + error.message)
        setLoading(false)
        return
      }
      const page = (data ?? []) as DnaRecord[]
      allRecords.push(...page)
      if (page.length < 1000) break
    }

    setTitles(allTitles)
    setRecords(allRecords)
    setSelectedId((current) => current || allRecords[0]?.title_id || allTitles[0]?.id || '')
    setError('')
    setLoading(false)
  }

  useEffect(() => { void loadData() }, [])

  const recordsById = useMemo(() => new Map(records.map((record) => [record.title_id, record] as const)), [records])
  const selectedTitle = titles.find((title) => title.id === selectedId)
  const selectedRecord = recordsById.get(selectedId)
  const draftCount = records.filter((record) => record.status === 'draft').length
  const approvedCount = records.filter((record) => record.status === 'approved').length

  const createDraft = async () => {
    if (!supabase || !selectedTitle || selectedRecord || working) return
    setWorking(true)
    setNotice('')
    setError('')
    try {
      const { error: insertError } = await supabase.from('title_dna').insert({ title_id: selectedId })
      if (insertError) throw insertError
      setNotice('Created a private draft. Add accurate bilingual summaries, tags, and remembered-scene clues before approval.')
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The Movie DNA draft could not be created.')
    } finally {
      setWorking(false)
    }
  }

  const importFromWikipedia = async () => {
    if (!supabase || working) return
    setWorking(true)
    setNotice('')
    setError('')
    let checked = 0
    let imported = 0
    let autoApproved = 0
    let needsReview = 0
    let notFound = 0
    let remaining = 0
    const failures: string[] = []
    const attemptedAgainAfter = Date.now() - 30 * 24 * 60 * 60 * 1000
    const temporaryRetryAfter = Date.now() - 15 * 60 * 1000

    try {
      // This importer runs directly from the signed-in admin page. It uses
      // Wikipedia's public CORS-enabled read API and writes through Supabase
      // RLS, so it does not depend on a separately deployed Edge Function.
      const candidates = titles.filter((title) => {
        const prior = recordsById.get(title.id)
        if (prior?.source_url) return false
        if (!prior?.source_attempted_at) return true
        if (prior.source_error?.startsWith('lookup-retry:')) {
          return Date.parse(prior.source_attempted_at) < temporaryRetryAfter
        }
        if (prior.source_error && !prior.source_error.startsWith('lookup-v3:')) return true
        return Date.parse(prior.source_attempted_at) < attemptedAgainAfter
      })
      const batch = candidates

      for (const title of batch) {
        const attemptedAt = new Date().toISOString()
        try {
          const source = await findWikipediaSynopsisForTitle(title)
          if (source.found) {
            const strongMatch = source.titleExact && source.yearVerified
            const sourceFields = {
              source_summary_en: source.summary,
              source_page_title: source.pageTitle,
              source_url: source.pageUrl,
              source_provider: 'Wikipedia (CC BY-SA)',
              source_retrieved_at: attemptedAt,
              source_attempted_at: attemptedAt,
              source_error: strongMatch
                ? null
                : 'lookup-v3: A likely article was found, but the title or release year needs an admin check before publishing.',
              status: strongMatch ? 'approved' : (recordsById.get(title.id)?.status ?? 'draft'),
              reviewed_at: strongMatch ? attemptedAt : (recordsById.get(title.id)?.reviewed_at ?? null),
            }

            if (recordsById.has(title.id)) {
              const { error: saveError } = await supabase
                .from('title_dna')
                .update(sourceFields)
                .eq('title_id', title.id)
              if (saveError) throw saveError
            } else {
              const { error: saveError } = await supabase
                .from('title_dna')
                .insert({
                  title_id: title.id,
                  ...sourceFields,
                  status: strongMatch ? 'approved' : 'draft',
                  reviewed_at: strongMatch ? attemptedAt : null,
                })
              if (saveError) throw saveError
            }

            imported += 1
            if (strongMatch) autoApproved += 1
            else needsReview += 1
          } else {
            const failureFields = {
              source_attempted_at: attemptedAt,
              source_error: 'lookup-v3: ' + source.reason,
            }
            if (recordsById.has(title.id)) {
              const { error: saveError } = await supabase
                .from('title_dna')
                .update(failureFields)
                .eq('title_id', title.id)
              if (saveError) throw saveError
            } else {
              const { error: saveError } = await supabase
                .from('title_dna')
                .insert({ title_id: title.id, ...failureFields })
              if (saveError) throw saveError
            }
            notFound += 1
          }
          checked += 1
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : 'The Wikipedia lookup failed.'
          const temporarilyBlocked = /rate-limit|HTTP 429|HTTP 503/i.test(message)
          failures.push(title.title + ': ' + message)
          const failureFields = {
            source_attempted_at: attemptedAt,
            source_error: (temporarilyBlocked ? 'lookup-retry: ' : 'lookup-v3: ') + message,
          }
          try {
            if (recordsById.has(title.id)) {
              const { error: saveError } = await supabase
                .from('title_dna')
                .update(failureFields)
                .eq('title_id', title.id)
              if (saveError) throw saveError
            } else {
              const { error: saveError } = await supabase
                .from('title_dna')
                .insert({ title_id: title.id, ...failureFields })
              if (saveError) throw saveError
            }
          } catch (saveReason) {
            failures.push(title.title + ': could not record the failed attempt (' + (saveReason instanceof Error ? saveReason.message : 'database write failed') + ')')
          }
          checked += 1
          remaining = Math.max(0, candidates.length - checked)
          setImportRemaining(remaining)
          if (temporarilyBlocked) break
        }

        remaining = Math.max(0, candidates.length - checked)
        setImportRemaining(remaining)
        setNotice('Automatically processed ' + checked + ' titles so far. Imported ' + imported + ' source summaries; ' + remaining + ' remain.')
        // Keep the public source request rate modest and predictable.
        await new Promise((resolve) => setTimeout(resolve, 1800))
      }

      setNotice(
        'Automatic Wikipedia import finished for ' + checked + ' titles: ' + imported + ' source summaries imported, '
        + autoApproved + ' automatically approved, ' + needsReview + ' awaiting review, '
        + notFound + ' without a reliable article. ' + remaining + ' remain.'
      )
      if (failures.length) setError(failures.join(' · '))
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The Wikipedia import could not be completed.')
    } finally {
      setWorking(false)
    }
  }

  const discoverFromWikipedia = async () => {
    if (!supabase || working || discoveryQuery.trim().length < 3) return
    setWorking(true)
    setNotice('')
    setError('')
    let created = 0
    let alreadyInCatalogue = 0
    let profilesSaved = 0
    const problems: string[] = []

    try {
      const articles = await searchWikipediaFromDescription(discoveryQuery.trim())
      if (!articles.length) {
        setNotice('Wikipedia returned no confident film or series candidates for that description. Try adding a distinctive subject, setting, or story detail.')
        return
      }

      for (const article of articles) {
        const titleName = cleanWikipediaTitle(article.pageTitle)
        const normalized = normalizeAdminTitle(titleName)
        if (!normalized) continue
        // Treat same-name titles with different known years as distinct.
        // If either year is unknown, prefer the existing catalogue record
        // rather than risk creating a duplicate.
        const existing = titles.find((item) =>
          normalizeAdminTitle(item.title) === normalized
          && (item.release_year === null || article.releaseYear === null || item.release_year === article.releaseYear)
        )
        const now = new Date().toISOString()
        const sourceFields = {
          source_summary_en: article.summary,
          source_page_title: article.pageTitle,
          source_url: article.pageUrl,
          source_provider: 'Wikipedia (CC BY-SA)',
          source_retrieved_at: now,
          source_attempted_at: now,
          source_error: 'wiki-discovery-v2: Discovered from a clue search. Verify the title, type, and year before approving its Movie DNA profile.',
          status: 'draft' as const,
        }

        if (existing) {
          alreadyInCatalogue += 1
          const existingRecord = recordsById.get(existing.id)
          // Recover an earlier partial import (catalogue row created but its
          // title_dna write failed) instead of silently skipping it forever.
          if (!existingRecord?.source_url) {
            const { error: saveError } = await supabase
              .from('title_dna')
              .upsert({
                title_id: existing.id,
                ...sourceFields,
                status: existingRecord?.status ?? 'draft',
              }, { onConflict: 'title_id' })
            if (saveError) {
              problems.push(titleName + ': found in the catalogue, but its Wikipedia source could not be synchronized (' + saveError.message + ').')
            } else {
              profilesSaved += 1
            }
          }
          continue
        }

        const slugBase = normalized.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'wikipedia-title'
        const slug = slugBase + (article.releaseYear ? '-' + article.releaseYear : '') + '-wiki-' + article.pageId
        const { data: insertedTitle, error: titleError } = await supabase
          .from('titles')
          .insert({
            title: titleName,
            kind: article.kind === 'TV series' ? 'series' : 'movie',
            release_year: article.releaseYear,
            genre: '',
            description: article.summary,
            short_description: article.summary,
            full_description: article.summary,
            slug,
          })
          .select('id')
          .single()
        if (titleError || !insertedTitle?.id) {
          problems.push(titleName + ': ' + (titleError?.message ?? 'The catalogue record was not returned.'))
          continue
        }

        const { error: dnaError } = await supabase.from('title_dna').insert({
          title_id: insertedTitle.id,
          ...sourceFields,
        })
        if (dnaError) {
          problems.push(titleName + ': catalogue title added, but its source record could not be saved (' + dnaError.message + '). Run discovery again to retry the source synchronization.')
        } else {
          profilesSaved += 1
        }
        created += 1
      }

      setNotice('Wikipedia discovery finished: ' + created + ' new catalogue titles added as private review drafts, ' + alreadyInCatalogue + ' already present, and ' + profilesSaved + ' source records saved.')
      if (problems.length) setError(problems.join(' · '))
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Wikipedia could not discover titles for that clue.')
    } finally {
      setWorking(false)
    }
  }

  const updateSummary = (key: 'identity_summary_en' | 'identity_summary_fa', value: string) => {
    setRecords((current) => current.map((record) => record.title_id === selectedId ? { ...record, [key]: value } : record))
  }

  const updateTags = (key: TagField, value: string) => {
    const tags = value.split('\n').map((entry) => entry.trim()).filter(Boolean).slice(0, 12)
    setRecords((current) => current.map((record) => record.title_id === selectedId ? { ...record, [key]: tags } : record))
  }

  const saveReview = async (approve: boolean) => {
    if (!supabase || !selectedRecord || working) return
    setWorking(true)
    setNotice('')
    setError('')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const { error: saveError } = await supabase
        .from('title_dna')
        .update({
          identity_summary_en: selectedRecord.identity_summary_en.trim(),
          identity_summary_fa: selectedRecord.identity_summary_fa.trim(),
          mood_tags: selectedRecord.mood_tags,
          theme_tags: selectedRecord.theme_tags,
          emotional_tags: selectedRecord.emotional_tags,
          story_tags: selectedRecord.story_tags,
          visual_tags: selectedRecord.visual_tags,
          setting_tags: selectedRecord.setting_tags,
          character_tags: selectedRecord.character_tags,
          scene_clues_en: selectedRecord.scene_clues_en,
          scene_clues_fa: selectedRecord.scene_clues_fa,
          status: approve ? 'approved' : 'draft',
          reviewed_at: approve ? new Date().toISOString() : null,
          reviewed_by: approve ? sessionData.session?.user.id ?? null : null,
        })
        .eq('title_id', selectedId)
      if (saveError) throw saveError
      setNotice(approve ? 'DNA profile approved and published to Experience.' : 'DNA draft saved. It is still hidden from visitors.')
      await loadData()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The DNA profile could not be saved.')
    } finally {
      setWorking(false)
    }
  }

  return (
    <section className="mt-7 space-y-6">
      <div className="admin-panel">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">Experience · Movie DNA</p>
            <h2 className="mt-2 font-serif text-2xl text-[var(--text)]">DNA library</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">Import summaries directly from Wikipedia into Glacier. This runs in the admin page through the public Wikipedia API and your existing admin database permissions; no separate Edge Function deployment or paid AI service is needed. Strong title/year matches are approved automatically and uncertain ones stay private for review.</p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <button type="button" disabled={working || loading || titles.length === 0} onClick={() => void importFromWikipedia()} className="admin-primary shrink-0">
              {working ? 'Importing catalogue…' : 'Import catalogue from Wikipedia'}
            </button>
            <button type="button" disabled={working || loading || !selectedTitle || Boolean(selectedRecord)} onClick={() => void createDraft()} className="admin-secondary shrink-0">
              {working ? 'Working…' : selectedRecord ? 'Profile already exists' : 'Create draft for selected title'}
            </button>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
          <label className="admin-label block">Discover new titles from a clue
            <input
              value={discoveryQuery}
              onChange={(event) => setDiscoveryQuery(event.target.value)}
              maxLength={300}
              placeholder="e.g. a movie about blocks and crafting"
              disabled={working}
              className="admin-field mt-2"
            />
          </label>
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">Searches Wikipedia's full-text index and imports matching films or series as private catalogue and Movie DNA drafts. Existing catalogue titles are skipped; review new records before publishing.</p>
          <button type="button" disabled={working || loading || discoveryQuery.trim().length < 3} onClick={() => void discoverFromWikipedia()} className="admin-secondary mt-3">
            {working ? 'Searching Wikipedia…' : 'Discover and add titles'}
          </button>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
            <p className="text-2xl font-semibold text-[var(--text)]">{titles.length}</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Catalogue titles</p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
            <p className="text-2xl font-semibold text-[var(--text)]">{draftCount}</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Awaiting review</p>
          </div>
          <div className="rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
            <p className="text-2xl font-semibold text-[var(--text)]">{approvedCount}</p>
            <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">Published profiles</p>
          </div>
        </div>

        {importRemaining !== null && <p className="mt-4 text-xs text-[var(--muted)]">{importRemaining} catalogue titles remain to be checked in the current import pass.</p>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-sm text-[var(--muted)]">{notice}</p>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs leading-6 text-[var(--muted)]">{error}</p>}
      </div>

      <div className="admin-panel">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-serif text-2xl text-[var(--text)]">Review a title's DNA</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Write and check the summaries, tags, and scene clues. Only approve a profile when its details are supported by the catalogue entry.</p>
          </div>
          <label className="admin-label w-full sm:max-w-sm">Choose a title
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)} className="admin-field mt-2">
              <option value="">Select a title</option>
              {titles.map((title) => {
                const record = recordsById.get(title.id)
                return <option key={title.id} value={title.id}>{title.title} · {record?.status ?? 'no profile yet'}</option>
              })}
            </select>
          </label>
        </div>

        {loading ? (
          <p className="mt-6 text-sm text-[var(--muted)]">Loading the DNA library…</p>
        ) : selectedTitle && selectedRecord ? (
          <div className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl text-[var(--text)]">{selectedTitle.title}</h3>
                <p className="mt-1 text-xs text-[var(--muted)]">{selectedTitle.release_year ?? ''} · {selectedTitle.kind} · {selectedTitle.genre ?? ''}</p>
              </div>
              <span className={selectedRecord.status === 'approved' ? 'rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-[var(--text)]' : 'rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-[var(--text)]'}>
                {selectedRecord.status === 'approved' ? 'Approved' : 'Draft · private'}
              </span>
            </div>

            {selectedRecord.source_summary_en && (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">Imported source synopsis · {selectedRecord.source_provider ?? 'External source'}</p>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{selectedRecord.source_summary_en}</p>
                {selectedRecord.source_url && <a href={selectedRecord.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-xs font-medium text-[var(--accent)] underline">{selectedRecord.source_page_title ?? 'Open source article'}</a>}
                {selectedRecord.source_error && <p className="mt-2 text-xs text-amber-500">{selectedRecord.source_error}</p>}
              </div>
            )}
            {selectedRecord.source_error && !selectedRecord.source_summary_en && <p className="rounded-xl border border-dashed border-[var(--line)] p-3 text-xs text-[var(--muted)]">Source lookup note: {selectedRecord.source_error}</p>}
            <div className="grid gap-4 md:grid-cols-2">
              <label className="admin-label">Identity summary · English
                <textarea rows={4} value={selectedRecord.identity_summary_en} onChange={(event) => updateSummary('identity_summary_en', event.target.value)} className="admin-field mt-2" />
              </label>
              <label className="admin-label" dir="rtl">خلاصه هویت سینمایی · فارسی
                <textarea rows={4} dir="rtl" value={selectedRecord.identity_summary_fa} onChange={(event) => updateSummary('identity_summary_fa', event.target.value)} className="admin-field mt-2" />
              </label>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {profileFields.map(({ key, label }) => (
                <label key={key} className="admin-label">{label}
                  <textarea rows={3} value={selectedRecord[key].join('\n')} onChange={(event) => updateTags(key, event.target.value)} className="admin-field mt-2" />
                  <span className="mt-1 block text-[10px] font-normal text-[var(--muted)]">One tag or clue per line.</span>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-3">
              <button type="button" disabled={working} onClick={() => void saveReview(false)} className="admin-secondary">{working ? 'Saving…' : 'Save as private draft'}</button>
              <button type="button" disabled={working || (!selectedRecord.identity_summary_en.trim() && !selectedRecord.source_summary_en.trim())} onClick={() => void saveReview(true)} className="admin-primary">{working ? 'Saving…' : selectedRecord.status === 'approved' ? 'Save approved DNA' : 'Approve and publish'}</button>
            </div>
          </div>
        ) : selectedTitle ? (
          <div className="mt-6 rounded-xl border border-dashed border-[var(--line)] p-6">
            <p className="font-serif text-lg text-[var(--text)]">{selectedTitle.title}</p>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">This title has no Movie DNA profile yet. Create a private draft, then add bilingual summaries, tags, and any remembered scenes that are explicitly supported by the catalogue information.</p>
            <button type="button" disabled={working} onClick={() => void createDraft()} className="admin-primary mt-4">{working ? 'Creating…' : 'Create private draft'}</button>
          </div>
        ) : (
          <p className="mt-6 rounded-xl border border-dashed border-[var(--line)] p-6 text-sm leading-6 text-[var(--muted)]">Choose a title to create or review its Movie DNA profile.</p>
        )}
      </div>

      <div className="admin-panel">
        <h2 className="font-serif text-xl text-[var(--text)]">Free database setup</h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-xs leading-6 text-[var(--muted)]">
          <li>Apply <code>supabase/migrations/202612190001_experience_movie_dna.sql</code> in the Supabase SQL Editor.</li>
          <li>Keep the project on its existing Supabase Free plan. No OpenAI key, external AI account, or separate AI billing is used.</li>
          <li>The Detective now searches Wikipedia directly from the page, and the admin importer uses the public Wikipedia API from this panel. Neither Wikipedia path depends on a separate Edge Function deployment.</li>
          <li>Use “Import catalogue from Wikipedia” to fill the library in batches; you do not need to create profiles one by one. Exact title/year matches become searchable automatically. Uncertain matches stay private for review.</li>
        </ol>
      </div>
    </section>
  )
}
