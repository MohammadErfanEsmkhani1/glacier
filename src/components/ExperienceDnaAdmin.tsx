import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { findWikipediaSynopsisForTitle, findWikipediaSynopsesForTitles, searchWikipediaFromDescription, type WikipediaArticle, type WikipediaDebugEvent } from '../lib/wikipedia'
import type { AdminDialogContent } from './AdminActionDialog'

type TitleOption = { id: string; title: string; release_year: number | null; kind: string; genre: string | null }
type AdminDebugLog = WikipediaDebugEvent & { at: string }
type ExperienceDnaAdminProps = { onFeedback?: (dialog: AdminDialogContent) => void }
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
    .replace(/\s*\((?=[^)]*(?:\b(?:film|movie|tv series|television series|miniseries|series)\b|\b(?:18|19|20|21)\d{2}\b))[^)]*\)\s*$/i, '')
    .trim()
}

function isSeriesKind(value: string) {
  return /series|television|tv|miniseries/i.test(value)
}

function hasCompleteWikipediaSource(record: DnaRecord | undefined) {
  return Boolean(record?.source_summary_en?.trim() && record.source_page_title?.trim() && record.source_url?.trim())
}

function findExistingCatalogueTitle(titles: TitleOption[], article: WikipediaArticle) {
  const normalized = normalizeAdminTitle(cleanWikipediaTitle(article.pageTitle))
  const sameTitle = titles.filter((title) => normalizeAdminTitle(title.title) === normalized)
  const sameKind = sameTitle.filter((title) =>
    isSeriesKind(title.kind) ? article.kind === 'TV series' : article.kind === 'Movie'
  )
  return sameKind.find((title) => title.release_year !== null && title.release_year === article.releaseYear)
    ?? sameKind.find((title) => title.release_year === null || article.releaseYear === null)
    ?? sameKind[0]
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

export default function ExperienceDnaAdmin({ onFeedback }: ExperienceDnaAdminProps) {
  const [titles, setTitles] = useState<TitleOption[]>([])
  const [records, setRecords] = useState<DnaRecord[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [importRemaining, setImportRemaining] = useState<number | null>(null)
  const [discoveryQuery, setDiscoveryQuery] = useState('')
  const [debugLogs, setDebugLogs] = useState<AdminDebugLog[]>([])
  const [debugRunning, setDebugRunning] = useState(false)
  const [debugLookupResult, setDebugLookupResult] = useState('')
  const [debugArticles, setDebugArticles] = useState<WikipediaArticle[]>([])
  const automaticSyncStarted = useRef(false)

  const appendDebug = useCallback((event: WikipediaDebugEvent) => {
    const entry: AdminDebugLog = { ...event, at: new Date().toISOString() }
    setDebugLogs((current) => [...current, entry].slice(-160))
    const prefix = '[Glacier Experience]'
    if (event.level === 'error') console.error(prefix, event.stage, event.message, event.details ?? {})
    else if (event.level === 'warn') console.warn(prefix, event.stage, event.message, event.details ?? {})
    else console.debug(prefix, event.stage, event.message, event.details ?? {})
  }, [])

  const loadData = async () => {
    appendDebug({ stage: 'supabase.connection-check', message: supabase ? 'Supabase client is configured.' : 'Supabase client is not configured.', level: supabase ? 'info' : 'error' })
    if (!supabase) {
      setError('Supabase is not configured for this deployment.')
      setLoading(false)
      return
    }

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      appendDebug({
        stage: 'supabase.session',
        level: sessionError ? 'warn' : 'info',
        message: sessionError ? 'Supabase session check returned an error.' : 'Supabase session check completed.',
        details: { hasSession: Boolean(sessionData.session), sessionError: sessionError?.message ?? null },
      })
    } catch (reason) {
      appendDebug({ stage: 'supabase.session', level: 'error', message: 'Supabase session check threw an exception.', details: { error: reason instanceof Error ? reason.message : String(reason) } })
    }

    appendDebug({ stage: 'supabase.titles-query', message: 'Reading the titles table in pages of 1,000.' })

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
        appendDebug({ stage: 'supabase.titles-query', level: 'error', message: 'The titles table query failed.', details: { code: error.code, message: error.message, details: error.details, hint: error.hint, offset } })
        setError('The Experience catalogue could not be loaded. ' + error.message)
        setLoading(false)
        return
      }
      const page = (data ?? []) as TitleOption[]
      appendDebug({ stage: 'supabase.titles-query', level: 'info', message: 'A catalogue page loaded.', details: { offset, returnedRows: page.length } })
      allTitles.push(...page)
      if (page.length < 1000) break
    }

    appendDebug({ stage: 'supabase.dna-query', message: 'Reading the title_dna table in pages of 1,000.' })
    const allRecords: DnaRecord[] = []
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from('title_dna')
        .select(profileSelection)
        .order('title_id', { ascending: true })
        .range(offset, offset + 999)
      if (error) {
        appendDebug({ stage: 'supabase.dna-query', level: 'error', message: 'The title_dna query failed; inspect migration, grants, or row-level security.', details: { code: error.code, message: error.message, details: error.details, hint: error.hint, offset } })
        setError('The Experience database is not ready. Apply the Movie DNA migration before using this panel. ' + error.message)
        setLoading(false)
        return
      }
      const page = (data ?? []) as DnaRecord[]
      appendDebug({ stage: 'supabase.dna-query', level: 'info', message: 'A Movie DNA page loaded.', details: { offset, returnedRows: page.length } })
      allRecords.push(...page)
      if (page.length < 1000) break
    }

    setTitles(allTitles)
    setRecords(allRecords)
    setSelectedId((current) => current || allRecords[0]?.title_id || allTitles[0]?.id || '')
    appendDebug({ stage: 'supabase.load-complete', level: 'info', message: 'Experience database load completed.', details: { catalogueTitles: allTitles.length, dnaRecords: allRecords.length, titlesWithoutDna: Math.max(0, allTitles.length - allRecords.length) } })
    setError('')
    setLoading(false)
  }

  useEffect(() => { void loadData() }, [])

  const recordsById = useMemo(() => new Map(records.map((record) => [record.title_id, record] as const)), [records])
  const selectedTitle = titles.find((title) => title.id === selectedId)
  const selectedRecord = recordsById.get(selectedId)
  const draftCount = records.filter((record) => record.status === 'draft').length
  const approvedCount = records.filter((record) => record.status === 'approved').length

  const debugClueSearch = async () => {
    const clue = discoveryQuery.trim()
    if (clue.length < 3 || debugRunning || working) return
    setDebugRunning(true)
    setDebugLookupResult('Testing Wikipedia clue search without saving any catalogue records…')
    appendDebug({ stage: 'admin.clue-debug-start', message: 'Manual clue test started; no database writes will be performed.', details: { clue } })
    try {
      const articles = await searchWikipediaFromDescription(clue, appendDebug)
      setDebugArticles(articles)
      const resultSummary = articles.length
        ? articles.map((article, index) => (index + 1) + '. ' + article.pageTitle + ' (' + article.kind + ', ' + article.relevance.toFixed(2) + ')').join(' · ')
        : 'No confident movie or TV candidates were returned.'
      setDebugLookupResult(resultSummary)
      appendDebug({
        stage: 'admin.clue-debug-result',
        level: articles.length ? 'info' : 'warn',
        message: articles.length ? 'Clue test returned candidate titles. No records were saved.' : 'Clue test returned no candidates. No records were saved.',
        details: { clue, candidateCount: articles.length, candidates: articles.map((article) => ({ title: article.pageTitle, kind: article.kind, year: article.releaseYear, relevance: article.relevance, url: article.pageUrl })) },
      })
      onFeedback?.({
        variant: articles.length ? 'success' : 'error',
        title: articles.length ? 'Clue search returned candidates' : 'No clue-search candidates',
        message: resultSummary,
      })
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setDebugArticles([])
      setDebugLookupResult('Clue test failed: ' + message)
      appendDebug({ stage: 'admin.clue-debug-result', level: 'error', message, details: { clue } })
      onFeedback?.({ variant: 'error', title: 'Clue search failed', message })
    } finally {
      setDebugRunning(false)
    }
  }

  const debugSelectedLookup = async () => {
    if (!selectedTitle || debugRunning) return
    setDebugRunning(true)
    setDebugLookupResult('Running a direct Wikipedia lookup for ' + selectedTitle.title + '…')
    appendDebug({ stage: 'admin.selected-title-debug', message: 'Manual diagnostic started.', details: { title: selectedTitle.title, kind: selectedTitle.kind, releaseYear: selectedTitle.release_year } })
    try {
      const source = await findWikipediaSynopsisForTitle(selectedTitle, appendDebug)
      if (source.found) {
        const summary = 'Found "' + source.pageTitle + '" · exact title: ' + (source.titleExact ? 'yes' : 'no') + ' · year verified: ' + (source.yearVerified ? 'yes' : 'no') + ' · relevance: ' + source.relevance.toFixed(2)
        setDebugLookupResult(summary + ' · ' + source.pageUrl)
        onFeedback?.({ variant: 'success', title: 'Wikipedia title found', message: summary })
      } else {
        setDebugLookupResult('No accepted page for "' + selectedTitle.title + '": ' + source.reason)
        onFeedback?.({ variant: 'error', title: 'Wikipedia title not matched', message: source.reason })
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setDebugLookupResult('Lookup failed: ' + message)
      appendDebug({ stage: 'admin.selected-title-debug-result', level: 'error', message, details: { title: selectedTitle.title } })
      onFeedback?.({ variant: 'error', title: 'Wikipedia lookup failed', message })
    } finally {
      setDebugRunning(false)
    }
  }


  const syncClueArticleToExistingTitle = async (article: WikipediaArticle) => {
    if (!supabase || working) return
    const title = findExistingCatalogueTitle(titles, article)
    if (!title) {
      const message = 'No exact movie/series title match exists in the loaded Glacier catalogue for "' + cleanWikipediaTitle(article.pageTitle) + '". Nothing was saved.'
      appendDebug({ stage: 'admin.clue-attach-no-match', level: 'warn', message, details: { articleTitle: article.pageTitle, catalogueTitleCount: titles.length } })
      setDebugLookupResult(message)
      onFeedback?.({ variant: 'error', title: 'No existing catalogue title matched', message })
      return
    }

    setWorking(true)
    setError('')
    setNotice('')
    appendDebug({
      stage: 'admin.clue-attach-start',
      message: 'Attaching a clue-search Wikipedia result to an existing catalogue title.',
      details: { catalogueTitle: title.title, titleId: title.id, wikipediaTitle: article.pageTitle, articleKind: article.kind, articleYear: article.releaseYear, relevance: article.relevance },
    })

    try {
      const now = new Date().toISOString()
      const yearVerified = title.release_year === null || article.releaseYear === title.release_year
      const titleExact = normalizeAdminTitle(title.title) === normalizeAdminTitle(cleanWikipediaTitle(article.pageTitle))
      const strongMatch = titleExact && yearVerified
      const reviewReason = !titleExact
        ? 'The Wikipedia page title is not an exact catalogue-title match.'
        : !yearVerified
          ? 'The catalogue release year (' + title.release_year + ') differs from the year found in the Wikipedia lead (' + article.releaseYear + '). Review this source before publishing.'
          : null
      const sourceFields = {
        source_summary_en: article.summary.trim(),
        source_page_title: article.pageTitle,
        source_url: article.pageUrl,
        source_provider: 'Wikipedia (CC BY-SA)',
        source_retrieved_at: now,
        source_attempted_at: now,
        source_error: reviewReason ? 'wiki-clue-review: ' + reviewReason : null,
        status: strongMatch ? 'approved' as const : 'draft' as const,
        reviewed_at: strongMatch ? now : null,
      }

      const { error: saveError } = await supabase
        .from('title_dna')
        .upsert({ title_id: title.id, ...sourceFields }, { onConflict: 'title_id' })

      if (saveError) {
        appendDebug({
          stage: 'supabase.clue-attach-write',
          level: 'error',
          message: 'The clue result matched a catalogue title, but Supabase rejected the source attachment.',
          details: { title: title.title, titleId: title.id, code: saveError.code, message: saveError.message, details: saveError.details, hint: saveError.hint },
        })
        throw saveError
      }

      const message = 'Saved Wikipedia source "' + article.pageTitle + '" to Glacier title "' + title.title + '". ' +
        (strongMatch ? 'The exact title and year match was approved.' : 'Saved as a private draft for year/title review.')
      appendDebug({
        stage: 'supabase.clue-attach-write',
        level: 'info',
        message: 'Wikipedia clue result was attached to the existing catalogue title.',
        details: { title: title.title, titleId: title.id, pageTitle: article.pageTitle, sourceUrl: article.pageUrl, status: sourceFields.status, yearVerified },
      })
      setDebugLookupResult(message)
      setNotice(message)
      onFeedback?.({ variant: strongMatch ? 'success' : 'error', title: strongMatch ? 'Wikipedia source attached' : 'Source saved for review', message })
      await loadData()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The Wikipedia source could not be attached to this catalogue title.'
      appendDebug({ stage: 'admin.clue-attach-failed', level: 'error', message, details: { articleTitle: article.pageTitle, catalogueTitle: title.title, titleId: title.id } })
      setError(message)
      onFeedback?.({ variant: 'error', title: 'Could not attach Wikipedia source', message })
    } finally {
      setWorking(false)
    }
  }


  const syncSelectedTitle = async () => {
    if (!supabase || !selectedTitle || working) return
    setWorking(true)
    setError('')
    setNotice('')
    setDebugLookupResult('Looking up and saving a Wikipedia source for ' + selectedTitle.title + '…')
    appendDebug({
      stage: 'admin.selected-title-sync-start',
      message: 'Starting a forced Wikipedia sync for the selected catalogue title, even if a previous record was marked complete.',
      details: { title: selectedTitle.title, titleId: selectedTitle.id, kind: selectedTitle.kind, releaseYear: selectedTitle.release_year },
    })

    try {
      const source = await findWikipediaSynopsisForTitle(selectedTitle, appendDebug)
      if (!source.found) {
        const message = 'No accepted Wikipedia source for "' + selectedTitle.title + '": ' + source.reason
        setDebugLookupResult(message)
        onFeedback?.({ variant: 'error', title: 'Selected title was not matched', message })
        return
      }

      const now = new Date().toISOString()
      const strongMatch = source.titleExact && source.yearVerified
      const sourceFields = {
        source_summary_en: source.summary,
        source_page_title: source.pageTitle,
        source_url: source.pageUrl,
        source_provider: 'Wikipedia (CC BY-SA)',
        source_retrieved_at: now,
        source_attempted_at: now,
        source_error: strongMatch ? null : 'lookup-manual-review: The article was found, but the title or release year needs an admin check before publishing.',
        status: strongMatch ? 'approved' as const : 'draft' as const,
        reviewed_at: strongMatch ? now : null,
      }

      const { error: saveError } = await supabase
        .from('title_dna')
        .upsert({ title_id: selectedTitle.id, ...sourceFields }, { onConflict: 'title_id' })

      if (saveError) {
        appendDebug({ stage: 'supabase.selected-title-write', level: 'error', message: 'Wikipedia returned an article, but Supabase rejected the source save.', details: { title: selectedTitle.title, code: saveError.code, message: saveError.message, details: saveError.details, hint: saveError.hint } })
        throw saveError
      }

      const message = 'Saved "' + source.pageTitle + '" to "' + selectedTitle.title + '". ' +
        (strongMatch ? 'Exact title and year checks passed.' : 'Saved privately for an admin title/year check.')
      appendDebug({ stage: 'supabase.selected-title-write', level: 'info', message: 'Forced selected-title Wikipedia synchronization was saved.', details: { title: selectedTitle.title, titleId: selectedTitle.id, pageTitle: source.pageTitle, sourceUrl: source.pageUrl, titleExact: source.titleExact, yearVerified: source.yearVerified, status: sourceFields.status } })
      setDebugLookupResult(message)
      setNotice(message)
      onFeedback?.({ variant: strongMatch ? 'success' : 'error', title: strongMatch ? 'Wikipedia source saved' : 'Source saved for review', message })
      await loadData()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The selected title could not be synchronized with Wikipedia.'
      appendDebug({ stage: 'admin.selected-title-sync-failed', level: 'error', message, details: { title: selectedTitle.title, titleId: selectedTitle.id } })
      setDebugLookupResult('Selected-title sync failed: ' + message)
      setError(message)
      onFeedback?.({ variant: 'error', title: 'Selected-title sync failed', message })
    } finally {
      setWorking(false)
    }
  }

  const copyDebugLog = async () => {
    const report = debugLogs.map((entry) => JSON.stringify({
      at: entry.at,
      stage: entry.stage,
      level: entry.level ?? 'debug',
      message: entry.message,
      details: entry.details ?? {},
    })).join('\n')
    try {
      await navigator.clipboard.writeText(report || 'No Experience diagnostic events yet.')
      onFeedback?.({ variant: 'success', title: 'Debug log copied', message: 'The latest Experience diagnostics were copied to the clipboard.' })
    } catch (reason) {
      onFeedback?.({ variant: 'error', title: 'Could not copy debug log', message: reason instanceof Error ? reason.message : 'Clipboard access was denied by the browser.' })
    }
  }

  const importFromWikipedia = async (manual = false) => {
    if (!supabase || working) return
    setWorking(true)
    setNotice('')
    setError('')
    appendDebug({ stage: 'admin.import-start', message: manual ? 'Manual Wikipedia catalogue sync started.' : 'Automatic Wikipedia catalogue sync started.', details: { catalogueTitles: titles.length, existingDnaRecords: records.length } })
    let checked = 0
    let imported = 0
    let autoApproved = 0
    let needsReview = 0
    let notFound = 0
    let remaining = 0
    let pausedForRateLimit = false
    const failures: string[] = []
    const attemptedAgainAfter = Date.now() - 24 * 60 * 60 * 1000
    const retryUncertainAfter = Date.now() - 6 * 60 * 60 * 1000
    const temporaryRetryAfter = Date.now() - 15 * 60 * 1000

    try {
      // This importer runs directly from the signed-in admin page. It uses
      // Wikipedia's public CORS-enabled read API and writes through Supabase
      // RLS, so it does not depend on a separately deployed Edge Function.
      const candidates = titles.filter((title) => {
        const prior = recordsById.get(title.id)
        // A URL by itself is not a completed import. Require the actual lead
        // summary and source page title too, otherwise a partial/failed write
        // can make a catalogue title disappear from every later sync.
        if (hasCompleteWikipediaSource(prior) && prior?.status === 'approved' && !prior.source_error) return false
        if (!prior?.source_attempted_at) return true
        if (prior.source_error?.startsWith('lookup-retry:')) {
          return Date.parse(prior.source_attempted_at) < temporaryRetryAfter
        }
        // Re-check imported-but-unverified source drafts sooner than total misses.
        if (prior.source_url && prior.status === 'draft') {
          return Date.parse(prior.source_attempted_at) < retryUncertainAfter
        }
        return Date.parse(prior.source_attempted_at) < attemptedAgainAfter
      })
      const batch = candidates
      const batchSize = 40
      appendDebug({
        stage: 'admin.import-candidates',
        level: 'info',
        message: 'Importer calculated the unresolved catalogue titles.',
        details: { totalTitles: titles.length, existingDnaRecords: records.length, eligibleForLookup: candidates.length, completeApprovedProfiles: titles.length - candidates.length },
      })

      if (batch.length === 0) {
        setImportRemaining(0)
        const completeCount = titles.filter((title) => {
          const prior = recordsById.get(title.id)
          return Boolean(hasCompleteWikipediaSource(prior) && prior?.status === 'approved' && !prior.source_error)
        }).length
        const message = titles.length
          ? 'No titles needed checking: ' + completeCount + ' of ' + titles.length + ' catalogue titles already have complete, approved Wikipedia source records.'
          : 'No catalogue titles were loaded from Supabase. Check the titles query and row-level security diagnostics before expecting Wikipedia sync to run.'
        appendDebug({ stage: 'admin.import-up-to-date', level: titles.length ? 'info' : 'warn', message, details: { totalTitles: titles.length, completeTitles: completeCount, dnaRecords: records.length } })
        setNotice(message)
        if (manual) onFeedback?.({ variant: titles.length ? 'success' : 'error', title: titles.length ? 'Catalogue already synchronized' : 'No catalogue titles loaded', message })
        return
      }

      for (let offset = 0; offset < batch.length; offset += batchSize) {
        const chunk = batch.slice(offset, offset + batchSize)
        appendDebug({ stage: 'admin.import-batch', message: 'Starting a Wikipedia lookup batch.', details: { offset, batchSize: chunk.length, titles: chunk.map((title) => title.title) } })
        const sources = await findWikipediaSynopsesForTitles(chunk, appendDebug)
        appendDebug({ stage: 'admin.import-batch-results', level: 'info', message: 'Wikipedia lookup batch returned per-title results.', details: { offset, batchSize: chunk.length, resultCount: sources.size, found: [...sources.values()].filter((item) => item.found).length, notFound: [...sources.values()].filter((item) => !item.found).length } })
        let stopForRateLimit = false

        for (const title of chunk) {
          const attemptedAt = new Date().toISOString()
          try {
            const source = sources.get(title.id) ?? {
              found: false as const,
              reason: 'Wikipedia did not return a result for this batch. It will be retried automatically.',
            }
            if (!sources.has(title.id)) {
              appendDebug({ stage: 'admin.title-result-missing', level: 'error', message: 'The bulk lookup returned no result entry for a title.', details: { title: title.title, titleId: title.id } })
            }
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
              if (saveError) {
                appendDebug({ stage: 'supabase.dna-write', level: 'error', message: 'Could not update an existing source synopsis.', details: { title: title.title, code: saveError.code, message: saveError.message, details: saveError.details, hint: saveError.hint } })
                throw saveError
              }
              appendDebug({ stage: 'supabase.dna-write', level: 'info', message: 'Updated an existing source synopsis.', details: { title: title.title, pageTitle: source.pageTitle, status: sourceFields.status } })
            } else {
              const { error: saveError } = await supabase
                .from('title_dna')
                .insert({
                  title_id: title.id,
                  ...sourceFields,
                  status: strongMatch ? 'approved' : 'draft',
                  reviewed_at: strongMatch ? attemptedAt : null,
                })
              if (saveError) {
                appendDebug({ stage: 'supabase.dna-write', level: 'error', message: 'Could not insert a source synopsis.', details: { title: title.title, code: saveError.code, message: saveError.message, details: saveError.details, hint: saveError.hint } })
                throw saveError
              }
              appendDebug({ stage: 'supabase.dna-write', level: 'info', message: 'Inserted a source synopsis.', details: { title: title.title, pageTitle: source.pageTitle, status: sourceFields.status } })
            }

            imported += 1
            if (strongMatch) autoApproved += 1
            else needsReview += 1
          } else {
            appendDebug({ stage: 'admin.title-not-found', level: 'warn', message: 'No accepted Wikipedia article was returned for a catalogue title.', details: { title: title.title, kind: title.kind, releaseYear: title.release_year, reason: source.reason } })
            const failureFields = {
              source_attempted_at: attemptedAt,
              source_error: (/rate-limit|temporarily rate-limiting|HTTP 429|HTTP 503/i.test(source.reason)
                ? 'lookup-retry: '
                : 'lookup-v3: ') + source.reason,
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
            if (/rate-limit|temporarily rate-limiting|HTTP 429|HTTP 503/i.test(source.reason)) {
              stopForRateLimit = true
            }
          }
          checked += 1
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : 'The Wikipedia lookup failed.'
          const dbFailure = reason as { code?: string; details?: string; hint?: string }
          appendDebug({
            stage: 'admin.title-process-failed',
            level: 'error',
            message: 'A title lookup or its Supabase save failed.',
            details: { title: title.title, titleId: title.id, error: message, code: dbFailure?.code ?? null, details: dbFailure?.details ?? null, hint: dbFailure?.hint ?? null },
          })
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
            const saveMessage = saveReason instanceof Error ? saveReason.message : 'database write failed'
            appendDebug({ stage: 'supabase.dna-write', level: 'error', message: 'Could not persist a failed title lookup for a later retry.', details: { title: title.title, error: saveMessage } })
            failures.push(title.title + ': could not record the failed attempt (' + saveMessage + ')')
          }
          checked += 1
          remaining = Math.max(0, candidates.length - checked)
          setImportRemaining(remaining)
          if (temporarilyBlocked) {
            stopForRateLimit = true
            break
          }
        }

          remaining = Math.max(0, candidates.length - checked)
          setImportRemaining(remaining)
          setNotice('Automatically processed ' + checked + ' titles so far. Imported ' + imported + ' source summaries; ' + remaining + ' remain.')
          if (stopForRateLimit) {
            pausedForRateLimit = true
            break
          }
        }

        // Each batch is one bulk Wikimedia request for up to 40 titles; a short
        // pause separates batches and keeps traffic predictable.
        if (offset + batchSize < batch.length) {
          await new Promise((resolve) => setTimeout(resolve, 350))
        }
      }

      appendDebug({
        stage: 'admin.import-complete',
        level: pausedForRateLimit || notFound ? 'warn' : 'info',
        message: 'Wikipedia catalogue sync finished.',
        details: { checked, imported, autoApproved, needsReview, notFound, remaining, pausedForRateLimit, failures },
      })
      setNotice(
        pausedForRateLimit
          ? 'Wikipedia temporarily limited requests. Progress is saved: ' + checked + ' titles checked, ' + imported + ' summaries imported, ' + remaining + ' remain. The unresolved titles will retry automatically on a later visit.'
          : 'Automatic Wikipedia sync finished for ' + checked + ' titles: ' + imported + ' source summaries imported, '
            + autoApproved + ' automatically approved, ' + needsReview + ' awaiting review, '
            + notFound + ' without a reliable article. ' + remaining + ' remain.'
      )
      if (failures.length) setError(failures.join(' · '))
      if (manual) {
        onFeedback?.({
          variant: pausedForRateLimit || notFound > 0 ? 'error' : 'success',
          title: pausedForRateLimit ? 'Wikipedia temporarily limited requests' : 'Wikipedia sync completed',
          message: checked + ' titles checked; ' + imported + ' source summaries imported; ' + notFound + ' not matched; ' + remaining + ' remain.',
        })
      }
      await loadData()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The Wikipedia import could not be completed.'
      appendDebug({ stage: 'admin.import-failed', level: 'error', message: 'The Wikipedia import operation failed.', details: { error: message } })
      setError(message)
      if (manual) onFeedback?.({ variant: 'error', title: 'Wikipedia sync failed', message })
    } finally {
      setWorking(false)
    }
  }

  useEffect(() => {
    if (loading || titles.length === 0 || automaticSyncStarted.current) return
    automaticSyncStarted.current = true
    void importFromWikipedia()
  }, [loading, titles.length, importFromWikipedia])

  const discoverFromWikipedia = async () => {
    if (!supabase || working || discoveryQuery.trim().length < 3) return
    setWorking(true)
    setNotice('')
    setError('')
    let created = 0
    let alreadyInCatalogue = 0
    let profilesSaved = 0
    const problems: string[] = []

    appendDebug({ stage: 'admin.clue-discovery-start', message: 'Starting clue-based title discovery.', details: { clue: discoveryQuery.trim() } })
    try {
      const articles = await searchWikipediaFromDescription(discoveryQuery.trim(), appendDebug)
      if (!articles.length) {
        const message = 'Wikipedia returned no confident film or series candidates for that description. Review the diagnostic log for requests and rejected candidates.'
        appendDebug({ stage: 'admin.clue-discovery-empty', level: 'warn', message, details: { clue: discoveryQuery.trim() } })
        setNotice(message)
        onFeedback?.({ variant: 'error', title: 'No confident Wikipedia candidates', message })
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
        const autoApproved = article.relevance >= 0.8
        const sourceFields = {
          source_summary_en: article.summary,
          source_page_title: article.pageTitle,
          source_url: article.pageUrl,
          source_provider: 'Wikipedia (CC BY-SA)',
          source_retrieved_at: now,
          source_attempted_at: now,
          source_error: autoApproved
            ? null
            : 'wiki-discovery-v3: This result is relevant but not strong enough to publish automatically.',
          status: autoApproved ? 'approved' as const : 'draft' as const,
          reviewed_at: autoApproved ? now : null,
        }

        if (existing) {
          alreadyInCatalogue += 1
          const existingRecord = recordsById.get(existing.id)
          // A clue discovery is also a source-refresh action. Do not treat a
          // stale URL as complete when its summary is empty or the page differs.
          const sourceAlreadyAttached = Boolean(
            existingRecord?.source_summary_en?.trim()
            && existingRecord.source_page_title?.trim()
            && existingRecord.source_url === sourceFields.source_url
          )
          if (!sourceAlreadyAttached || (existingRecord?.status !== 'approved' && autoApproved)) {
            const { error: saveError } = await supabase
              .from('title_dna')
              .upsert({
                title_id: existing.id,
                ...sourceFields,
                status: existingRecord?.status === 'approved' ? 'approved' : sourceFields.status,
                reviewed_at: existingRecord?.status === 'approved' ? existingRecord.reviewed_at : sourceFields.reviewed_at,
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

      const summary = 'Wikipedia discovery finished: ' + created + ' new catalogue titles added, ' + alreadyInCatalogue + ' already present, ' + profilesSaved + ' source records saved.'
      appendDebug({ stage: 'admin.clue-discovery-complete', level: problems.length ? 'warn' : 'info', message: summary, details: { created, alreadyInCatalogue, profilesSaved, problems } })
      setNotice(summary + ' Strong matches were approved automatically; uncertain matches remain private.')
      if (problems.length) setError(problems.join(' · '))
      onFeedback?.({ variant: problems.length ? 'error' : 'success', title: problems.length ? 'Discovery finished with issues' : 'Wikipedia discovery completed', message: summary + (problems.length ? ' ' + problems.join(' · ') : '') })
      await loadData()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Wikipedia could not discover titles for that clue.'
      appendDebug({ stage: 'admin.clue-discovery-failed', level: 'error', message, details: { clue: discoveryQuery.trim() } })
      setError(message)
      onFeedback?.({ variant: 'error', title: 'Wikipedia discovery failed', message })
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
      const message = approve ? 'DNA profile approved and published to Experience.' : 'DNA draft saved. It is still hidden from visitors.'
      setNotice(message)
      onFeedback?.({ variant: 'success', title: approve ? 'DNA profile published' : 'DNA draft saved', message })
      await loadData()
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'The DNA profile could not be saved.'
      appendDebug({ stage: 'supabase.review-save', level: 'error', message, details: { title: selectedTitle?.title } })
      setError(message)
      onFeedback?.({ variant: 'error', title: 'Could not save DNA profile', message })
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
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">The library automatically synchronizes catalogue titles with Wikipedia when this page opens. It checks titles in bulk, resumes from saved results, retries misses, and publishes strong matches without per-title approval. No paid AI service or API key is used.</p>
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <button type="button" disabled={working || loading || titles.length === 0} onClick={() => void importFromWikipedia(true)} className="admin-secondary shrink-0">
              {working ? 'Syncing catalogue…' : 'Run sync again'}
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
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]">Searches Wikipedia's full-text index, adds matching films or series to the catalogue, and automatically publishes high-confidence article matches. Less certain matches remain private rather than being presented as verified.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={working || loading || discoveryQuery.trim().length < 3} onClick={() => void discoverFromWikipedia()} className="admin-secondary">
              {working ? 'Searching Wikipedia…' : 'Discover and add titles'}
            </button>
            <button type="button" disabled={working || debugRunning || loading || discoveryQuery.trim().length < 3} onClick={() => void debugClueSearch()} className="admin-secondary">
              {debugRunning ? 'Testing…' : 'Test clue only (no save)'}
            </button>
          </div>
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
        {selectedTitle && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" disabled={working || debugRunning} onClick={() => void debugSelectedLookup()} className="admin-secondary">
              {debugRunning ? 'Running title diagnostic…' : 'Debug selected title'}
            </button>
            <button type="button" disabled={working || debugRunning} onClick={() => void syncSelectedTitle()} className="admin-primary">
              {working ? 'Syncing selected title…' : 'Force sync selected title'}
            </button>
            <span className="text-xs text-[var(--muted)]">The force-sync button looks up this title directly and saves its Wikipedia synopsis even when the automatic importer previously skipped it.</span>
          </div>
        )}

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
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">No reliable Wikipedia article has been matched yet. The automatic catalogue sync will retry this title on a later pass.</p>
          </div>
        ) : (
          <p className="mt-6 rounded-xl border border-dashed border-[var(--line)] p-6 text-sm leading-6 text-[var(--muted)]">Choose a title to create or review its Movie DNA profile.</p>
        )}
      </div>

      <div className="admin-panel">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl text-[var(--text)]">Connection & lookup diagnostics</h2>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Live browser diagnostics for Supabase connectivity, Wikimedia HTTP responses, returned pages, candidate rejection reasons, and database writes. The same events appear in the browser console with the prefix <code>[Glacier Experience]</code>.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!debugLogs.length} onClick={() => void copyDebugLog()} className="admin-secondary">Copy debug log</button>
            <button type="button" disabled={!debugLogs.length} onClick={() => setDebugLogs([])} className="admin-secondary">Clear log</button>
          </div>
        </div>
        {debugLookupResult && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3 text-xs leading-6 text-[var(--muted)]">{debugLookupResult}</p>}
        {debugArticles.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold text-[var(--text)]">Clue candidates · searching does not save them automatically</p>
            {debugArticles.map((article) => {
              const matchedTitle = findExistingCatalogueTitle(titles, article)
              return (
                <div key={article.pageId} className="flex flex-col gap-3 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text)]">{article.pageTitle}</p>
                    <p className="mt-1 text-[10px] text-[var(--muted)]">{article.kind} · {article.releaseYear ?? 'year unknown'} · relevance {article.relevance.toFixed(2)}</p>
                  </div>
                  {matchedTitle ? (
                    <button type="button" disabled={working} onClick={() => void syncClueArticleToExistingTitle(article)} className="admin-secondary shrink-0">
                      Attach to {matchedTitle.title}
                    </button>
                  ) : (
                    <span className="shrink-0 text-[10px] text-[var(--muted)]">No exact matching catalogue title</span>
                  )}
                </div>
              )
            })}
          </div>
        )}
        <div className="mt-4 max-h-[28rem] space-y-2 overflow-auto rounded-xl border border-[var(--line)] bg-[var(--page)]/70 p-3 font-mono text-[10px] leading-5">
          {debugLogs.length ? debugLogs.slice(-60).reverse().map((entry, index) => (
            <details key={entry.at + '-' + index} className="border-b border-[var(--line)]/70 pb-2 last:border-0">
              <summary className={entry.level === 'error' ? 'cursor-pointer text-red-400' : entry.level === 'warn' ? 'cursor-pointer text-amber-400' : 'cursor-pointer text-[var(--text)]'}>
                {new Date(entry.at).toLocaleTimeString()} · {entry.stage} · {entry.message}
              </summary>
              {entry.details && <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-[var(--muted)]">{JSON.stringify(entry.details, null, 2)}</pre>}
            </details>
          )) : <p className="text-[var(--muted)]">No debug events yet. Loading the panel or running a title diagnostic will populate this log.</p>}
        </div>
      </div>

      <div className="admin-panel">
        <h2 className="font-serif text-xl text-[var(--text)]">Free database setup</h2>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-xs leading-6 text-[var(--muted)]">
          <li>Apply <code>supabase/migrations/202612190001_experience_movie_dna.sql</code> and <code>supabase/migrations/202612210001_experience_detective_search_all_catalogue_titles.sql</code> in the Supabase SQL Editor. The second migration makes Detective search every catalogue title, including titles without an existing DNA profile.</li>
          <li>Keep the project on its existing Supabase Free plan. No OpenAI key, external AI account, or separate AI billing is used.</li>
          <li>The Detective now searches Wikipedia directly from the page, and the admin importer uses the public Wikipedia API from this panel. Neither Wikipedia path depends on a separate Edge Function deployment.</li>
          <li>Opening this admin page starts the catalogue sync automatically. Exact title/type matches with no conflicting known year are approved and searchable without creating or approving individual profiles.</li>
        </ol>
      </div>
    </section>
  )
}
