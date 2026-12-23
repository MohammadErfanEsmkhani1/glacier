import { useCallback, useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { getTitleUrl, refreshCatalog, useCatalog, useCatalogReady, type CatalogTitle } from '../lib/catalog'
import { fetchAllPages } from '../lib/paginatedQuery'
import { useFavorites } from '../lib/favorites'
import { supabase } from '../lib/supabase'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { getPosterImageUrl } from '../lib/imagekit'
import LocalizedTitle from './LocalizedTitle'
import { buildDetectiveSearchPlan } from '../lib/detectiveSearch'
import { filterTitleWordCollisions, inferMovieDnaSignals, type MovieDnaSignals } from '../lib/movieDnaSignals'
import { buildMovieTaste } from '../lib/movieTaste'

type DnaProfile = {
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
  source_summary_en: string
}

type DetectiveMatch = DnaProfile & {
  source_summary_en: string
  source_page_title: string | null
  source_url: string | null
  title: string
  slug: string
  kind: string
  release_year: number | null
  genre: string
  short_description: string
  poster_url: string | null
  similarity: number
}

function signalsForTitle(title: CatalogTitle | undefined, profile: DnaProfile | undefined): MovieDnaSignals {
  const inferred = inferMovieDnaSignals({
    title: title?.title,
    genre: title?.genre,
    short_description: title?.short_description,
    full_description: title?.full_description,
    identity_summary_en: profile?.identity_summary_en,
    source_summary_en: profile?.source_summary_en,
    scene_clues_en: profile?.scene_clues_en,
  })

  const preferCurated = (curated: string[] | null | undefined, fallback: string[]) => {
    const seen = new Set<string>()
    return [...(curated ?? []), ...fallback].flatMap((rawTag) => {
      const tag = rawTag.normalize('NFKC').replace(/\s+/g, ' ').trim()
      const key = tag.toLocaleLowerCase()
      if (!tag || seen.has(key)) return []
      seen.add(key)
      return [tag]
    })
  }

  return {
    genre_tags: inferred.genre_tags,
    mood_tags: filterTitleWordCollisions(
      title?.title,
      preferCurated(profile?.mood_tags, inferred.mood_tags),
      inferred.mood_tags,
    ),
    theme_tags: preferCurated(profile?.theme_tags, inferred.theme_tags),
    emotional_tags: preferCurated(profile?.emotional_tags, inferred.emotional_tags),
    story_tags: preferCurated(profile?.story_tags, inferred.story_tags),
    visual_tags: preferCurated(profile?.visual_tags, inferred.visual_tags),
    setting_tags: preferCurated(profile?.setting_tags, inferred.setting_tags),
    character_tags: preferCurated(profile?.character_tags, inferred.character_tags),
  }
}

function posterFor(item: Pick<CatalogTitle, 'poster_url'>) {
  return item.poster_url ? (
    <img src={getPosterImageUrl(item.poster_url, 360)} alt="" className="h-full w-full rounded-xl object-cover" loading="lazy" />
  ) : (
    <div className="catalogue-artwork home-artwork artwork-1 flex h-full items-end rounded-xl p-2">
      <span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[8px] uppercase tracking-[0.16em] text-white">GLACIER</span>
    </div>
  )
}

export default function ExperiencePage() {
  const titles = useCatalog()
  const catalogReady = useCatalogReady()
  const {
    userId,
    favoriteIds,
    recentIds,
    loading: favoritesLoading,
    recentLoading,
    toggleFavorite,
    refresh: refreshPersonalLists,
  } = useFavorites()

  const [profiles, setProfiles] = useState<DnaProfile[]>([])
  const [dnaLoading, setDnaLoading] = useState(true)
  const [dnaError, setDnaError] = useState('')
  const [description, setDescription] = useState('')
  const [detecting, setDetecting] = useState(false)
  const [detectiveError, setDetectiveError] = useState('')
  const [matches, setMatches] = useState<DetectiveMatch[]>([])
  const [dnaDebugOpen, setDnaDebugOpen] = useState(false)
  const [dnaDebugRunCount, setDnaDebugRunCount] = useState(0)
  const [dnaDebugQuery, setDnaDebugQuery] = useState('')
  const [dnaDebugFilter, setDnaDebugFilter] = useState<'all' | 'recommended' | 'excluded'>('all')
  const [dnaDebugStatus, setDnaDebugStatus] = useState('')
  const [dnaDebugBusy, setDnaDebugBusy] = useState(false)

  const loadApprovedDna = useCallback(async () => {
    setDnaLoading(true)
    const client = supabase
    if (!client) {
      setDnaError('Experience needs the Supabase database connection.')
      setDnaLoading(false)
      return
    }

    try {
      const approvedRows = await fetchAllPages((from, to) => client
        .from('title_dna')
        .select('title_id,identity_summary_en,identity_summary_fa,mood_tags,theme_tags,emotional_tags,story_tags,visual_tags,setting_tags,character_tags,scene_clues_en,scene_clues_fa,source_summary_en')
        .eq('status', 'approved')
        .order('title_id', { ascending: true })
        .range(from, to))
      setDnaError('')
      setProfiles(approvedRows as DnaProfile[])
    } catch (error) {
      setDnaError(error instanceof Error ? error.message : 'The Movie DNA library could not be loaded.')
      setProfiles([])
    } finally {
      setDnaLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadApprovedDna()
  }, [loadApprovedDna])

  const profileByTitleId = useMemo(
    () => new Map(profiles.map((profile) => [profile.title_id, profile] as const)),
    [profiles],
  )

  const titleById = useMemo(
    () => new Map(titles.map((title) => [title.id, title] as const)),
    [titles],
  )

  const titleSignalsById = useMemo(
    () => new Map(titles.map((title) => [
      title.id,
      signalsForTitle(title, profileByTitleId.get(title.id)),
    ] as const)),
    [titles, profileByTitleId],
  )

  const movieTaste = useMemo(() => {
    const items = titles.map((title) => ({
      id: title.id,
      signals: titleSignalsById.get(title.id) ?? inferMovieDnaSignals({}),
    }))
    const itemById = new Map(items.map((item) => [item.id, item] as const))

    return buildMovieTaste({
      favorites: favoriteIds.flatMap((id) => {
        const item = itemById.get(id)
        return item ? [item] : []
      }),
      recent: recentIds.flatMap((id) => {
        const item = itemById.get(id)
        return item ? [item] : []
      }),
      catalogue: items,
      limit: 6,
    })
  }, [favoriteIds, recentIds, titleSignalsById, titles, dnaDebugRunCount])

  const personalDNA = movieTaste.groups
  const recommendations = movieTaste.recommendations.flatMap((recommendation) => {
    const title = titleById.get(recommendation.titleId)
    if (!title) return []
    return [{
      ...recommendation,
      title,
      profile: profileByTitleId.get(title.id),
    }]
  })

  const dnaDebugSources = useMemo(() => {
    const sourceIds = [...new Set([...favoriteIds, ...recentIds])]
    return sourceIds.map((id) => {
      const title = titleById.get(id)
      const profile = profileByTitleId.get(id)
      const inferredSignals = inferMovieDnaSignals({
        title: title?.title,
        genre: title?.genre,
        short_description: title?.short_description,
        full_description: title?.full_description,
        identity_summary_en: profile?.identity_summary_en,
        source_summary_en: profile?.source_summary_en,
        scene_clues_en: profile?.scene_clues_en,
      })
      const finalSignals = titleSignalsById.get(id) ?? inferMovieDnaSignals({})
      const signalCount = Object.values(finalSignals).reduce((total, values) => total + values.length, 0)
      return {
        id,
        displayTitle: title?.title ?? 'Unresolved catalogue title',
        resolved: Boolean(title),
        sources: [
          ...(favoriteIds.includes(id) ? ['Favorite'] : []),
          ...(recentIds.includes(id) ? ['Recently explored'] : []),
        ],
        catalogueTitle: title,
        profile,
        inferredSignals,
        finalSignals,
        signalCount,
      }
    })
  }, [favoriteIds, recentIds, titleById, profileByTitleId, titleSignalsById])

  const filteredDnaDebugSources = dnaDebugSources.filter((source) => {
    if (!dnaDebugQuery.trim()) return true
    const query = dnaDebugQuery.trim().toLocaleLowerCase()
    return source.displayTitle.toLocaleLowerCase().includes(query)
      || source.id.toLocaleLowerCase().includes(query)
      || source.sources.some((value) => value.toLocaleLowerCase().includes(query))
  })

  const filteredDnaDebugCandidates = movieTaste.diagnostics.candidateEvaluations.filter((candidate) => {
    if (dnaDebugFilter === 'recommended' && candidate.status !== 'recommended') return false
    if (dnaDebugFilter === 'excluded' && candidate.status === 'recommended') return false
    if (!dnaDebugQuery.trim()) return true
    const title = titleById.get(candidate.titleId)
    const query = dnaDebugQuery.trim().toLocaleLowerCase()
    return (title?.title ?? candidate.titleId).toLocaleLowerCase().includes(query)
      || candidate.reason.toLocaleLowerCase().includes(query)
      || candidate.matchedSignals.some((signal) => signal.tag.toLocaleLowerCase().includes(query))
  })

  const handleRefreshDnaDebugger = async () => {
    setDnaDebugBusy(true)
    setDnaDebugStatus('Refreshing your private lists and approved Movie DNA records…')
    try {
      await Promise.all([refreshPersonalLists(), refreshCatalog(), loadApprovedDna()])
      setDnaDebugRunCount((count) => count + 1)
      setDnaDebugStatus('Refresh finished. The analysis now uses the latest data successfully loaded by each source.')
    } catch (error) {
      setDnaDebugStatus(error instanceof Error ? error.message : 'The diagnostic refresh failed.')
    } finally {
      setDnaDebugBusy(false)
    }
  }

  const handleCopyDnaDebugReport = async () => {
    const report = {
      generatedAt: new Date().toISOString(),
      privacy: 'Generated in this browser from the signed-in user lists and public catalogue data. No report is sent to Glacier.',
      stages: {
        inputs: {
          favoriteIds,
          recentIds,
          unresolvedSourceIds: dnaDebugSources.filter((source) => !source.resolved).map((source) => source.id),
          sources: dnaDebugSources.map((source) => ({
            id: source.id,
            title: source.displayTitle,
            resolved: source.resolved,
            sources: source.sources,
            genre: source.catalogueTitle?.genre ?? null,
            shortDescription: source.catalogueTitle?.short_description ?? null,
            fullDescription: source.catalogueTitle?.full_description ?? null,
            approvedProfileFound: Boolean(source.profile),
            identitySummary: source.profile?.identity_summary_en ?? null,
            importedSummary: source.profile?.source_summary_en ?? null,
            curatedSignals: source.profile ? {
              mood: source.profile.mood_tags ?? [],
              themes: source.profile.theme_tags ?? [],
              emotional: source.profile.emotional_tags ?? [],
              story: source.profile.story_tags ?? [],
              visual: source.profile.visual_tags ?? [],
              setting: source.profile.setting_tags ?? [],
              characters: source.profile.character_tags ?? [],
            } : null,
            inferredSignals: source.inferredSignals,
            finalSignals: source.finalSignals,
          })),
        },
        profile: movieTaste.diagnostics.profileSignals,
        candidates: movieTaste.diagnostics.candidateEvaluations.map((candidate) => ({
          ...candidate,
          title: titleById.get(candidate.titleId)?.title ?? candidate.titleId,
        })),
        summary: movieTaste.diagnostics,
      },
    }

    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2))
      setDnaDebugStatus('Full DNA debug report copied as JSON.')
    } catch {
      setDnaDebugStatus('Clipboard access was blocked. Open this panel in a secure browser context and allow clipboard access.')
    }
  }

  const handleDetectiveSearch = async () => {
    if (description.trim().length < 8) {
      setDetectiveError('Add a few more details about the scene or story you remember.')
      return
    }
    if (!supabase) {
      setDetectiveError("Glacier's database connection is not configured in this deployment.")
      setMatches([])
      return
    }

    setDetecting(true)
    setDetectiveError('')
    setMatches([])

    try {
      // Search Glacier directly. This uses the approved synced Wikipedia
      // summaries and approved Movie DNA alongside the title's own metadata.
      // No live Wikipedia result is allowed to replace a missing catalogue hit.
      const searchPlan = buildDetectiveSearchPlan(description.trim())
      if (!searchPlan.queryGroups.length) {
        setDetectiveError('Add a title name or at least one concrete clue such as a genre, character, story event, setting, or object.')
        return
      }
      const { data, error } = await supabase.rpc('search_title_dna_semantic', {
        p_query_text: searchPlan.queryText,
        p_query_groups: searchPlan.queryGroups,
        p_group_weights: searchPlan.groupWeights,
        p_excluded_groups: searchPlan.excludedGroups,
        p_match_count: 8,
      })

      if (error) {
        console.error('[Glacier Movie Detective] Saved-catalogue RPC failed.', {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
        })
        if (error.code === '42501') {
          throw new Error(
            "Glacier's saved-catalogue search permission is missing. Apply the latest Movie Detective migration in the Supabase SQL Editor, then retry. Database error: " + error.message
          )
        }
        if (error.code === '42883' || error.code === 'PGRST202') {
          throw new Error(
            "The new Movie Detective search function is not installed yet. Run supabase/migrations/202612230003_experience_detective_semantic_search.sql in the Supabase SQL Editor, then retry. Database error: " + error.message
          )
        }
        throw new Error(
          "Glacier's saved catalogue search failed (" + error.code + '): ' + error.message
        )
      }

      const results = (data ?? []) as DetectiveMatch[]
      setMatches(results)

      if (!results.length) {
        setDetectiveError("No matching title was found in Glacier's saved catalogue. Try describing a different scene, character, setting, or story detail.")
      }
    } catch (error) {
      setMatches([])
      setDetectiveError(error instanceof Error ? error.message : "Glacier's saved catalogue could not be searched.")
    } finally {
      setDetecting(false)
    }
  }

  const signedIn = Boolean(userId)
  const sourceCount = new Set([...favoriteIds, ...recentIds]).size
  const hasPersonalDNA = personalDNA.some((group) => group.tags.length > 0)

  return (
    <main data-preloader-pending={catalogReady && !favoritesLoading && !recentLoading && !dnaLoading ? undefined : 'true'} className="min-h-screen px-5 pb-24 pt-36 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <motion.header initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55 }} className="mb-10">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">GLACIER · CINEMATIC INTELLIGENCE</p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="font-serif text-5xl text-[var(--text)] sm:text-6xl">{translate('Experience')}</h1>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-[var(--muted)]">{translate('Discover the stories that feel like yours.')}</p>
            </div>
            <span className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-2 text-xs text-[var(--muted)]">{translate('Your taste, your next discovery')}</span>
          </div>
        </motion.header>

        {dnaError && (
          <div role="status" className="mb-7 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 text-sm leading-6 text-[var(--muted)]">
            {translate(dnaError)}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,.92fr)_minmax(0,1.08fr)]">
          <section className="relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl sm:p-8">
            <div className="pointer-events-none absolute -right-14 -top-14 h-52 w-52 rounded-full bg-[var(--accent)]/10 blur-3xl" />
            <div className="relative z-10 flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate('YOUR CINEMATIC IDENTITY')}</p>
                <h2 className="mt-3 font-serif text-3xl text-[var(--text)]">{translate('Your Movie DNA')}</h2>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('A living picture of the moods, themes, and stories you return to.')}</p>
              </div>
              <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--page)] text-[var(--accent)]">
                <svg viewBox="0 0 32 32" width="30" height="30" fill="none" aria-hidden="true">
                  <path d="M8 3c16 5 0 21 16 26M24 3C8 8 24 24 8 29" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <path d="M10 7h12M9 14h14M9 21h14M10 27h12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity=".55" />
                </svg>
              </div>
            </div>

            {!signedIn ? (
              <div className="relative z-10 mt-8 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-5">
                <h3 className="font-serif text-xl text-[var(--text)]">{translate('Your taste starts with you.')}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Sign in to connect your favorites and recently watched titles to a personal Movie DNA. Movie Detective can search Glacier’s saved public catalogue without signing in.')}</p>
                <a href={localizePath('/login')} className="mt-5 inline-flex rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#101628]">{translate('Sign in')}</a>
              </div>
            ) : (favoritesLoading || recentLoading || dnaLoading) ? (
              <div className="relative z-10 mt-8 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-5">
                <h3 className="font-serif text-xl text-[var(--text)]">{translate('Reading your cinematic taste…')}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Glacier is combining your favorites with a lighter signal from titles you recently explored.')}</p>
              </div>
            ) : !hasPersonalDNA ? (
              <div className="relative z-10 mt-8 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-5">
                <h3 className="font-serif text-xl text-[var(--text)]">{translate(sourceCount > 0 ? 'Your saved titles need more detail.' : 'Your DNA is taking shape.')}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate(sourceCount > 0 ? 'Your lists are connected, but those catalogue entries do not yet contain enough genre or story information to identify taste signals.' : 'Save or open a few titles, and Glacier will start finding the patterns in your taste.')}</p>
                <p className="mt-4 text-xs text-[var(--muted)]">{translate('Titles contributing to your profile')}: {sourceCount}</p>
              </div>
            ) : (
              <div className="relative z-10 mt-7 space-y-5">
                <div className="flex flex-wrap gap-2">
                  {personalDNA.flatMap((group) => group.tags.slice(0, 2)).slice(0, 8).map((tag) => (
                    <span key={tag.tag} title={tag.favoriteSupport + ' favorite(s), ' + tag.recentSupport + ' recent view(s)'} className="rounded-full border border-[var(--line)] bg-[var(--page)] px-3 py-1.5 text-xs text-[var(--text)]">{translate(tag.tag)}</span>
                  ))}
                </div>
                <div className="space-y-4">
                  {personalDNA.map((group) => (
                    <div key={group.label}>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--muted)]">{translate(group.label)}</span>
                        <span className="text-[10px] text-[var(--muted)]">{group.tags.length} {translate('signals')}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {group.tags.map((tag) => <span key={tag.tag} title={'Found in ' + tag.favoriteSupport + ' favorite(s) and ' + tag.recentSupport + ' recent view(s)'} className="rounded-lg bg-[var(--page)] px-3 py-2 text-xs text-[var(--text)]">{translate(tag.tag)}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="border-t border-[var(--line)] pt-4 text-xs leading-6 text-[var(--muted)]">{translate('Analyzed')} {movieTaste.favoriteCount} {translate('favorites')} {translate('as strong preference signals')} {translate('and')} {movieTaste.recentOnlyCount} {translate('recent views as lighter interest signals')}. {translate('Your lists stay private to your account. Curated DNA is preferred; descriptive signals are inferred from catalogue data.')}</p>
              </div>
            )}

            <div className="relative z-10 mt-7 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/65 p-4">
                <p className="text-2xl font-semibold text-[var(--text)]">{favoriteIds.length}</p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">{translate('Favorites')}</p>
              </div>
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/65 p-4">
                <p className="text-2xl font-semibold text-[var(--text)]">{recentIds.length}</p>
                <p className="mt-1 text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">{translate('Recently watched')}</p>
              </div>
            </div>
          </section>

          <section className="relative overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl sm:p-8">
            <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-sky-400/10 blur-3xl" />
            <div className="relative z-10">
              <div className="flex items-start gap-4">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--page)] text-[var(--accent)]">
                  <svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5M8 10.8h5.6M10.8 8v5.6" />
                  </svg>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate('THE MOVIE YOU CANNOT REMEMBER')}</p>
                  <h2 className="mt-2 font-serif text-3xl text-[var(--text)]">{translate('Movie Detective')}</h2>
                  <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Describe a scene, a feeling, or part of the story. Movie Detective searches only Glacier’s saved catalogue, using synced Wikipedia summaries and approved Movie DNA to find the titles that actually exist in your library.')}</p>
                </div>
              </div>

              <label className="mt-7 block">
                <span className="mb-2 block text-xs font-medium text-[var(--text)]">{translate('What do you remember?')}</span>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={700}
                  rows={5}
                  disabled={detecting}
                  placeholder={translate('I remember a quiet town where people slowly realize that their memories do not match…')}
                  className="glacier-focus w-full resize-y rounded-2xl border border-[var(--line)] bg-[var(--page)] p-4 text-sm leading-7 text-[var(--text)] outline-none placeholder:text-[var(--muted)] disabled:opacity-60"
                />
              </label>
              <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-[var(--muted)]">
                <span>{translate('English and Persian descriptions are supported. Your clue is searched against Glacier’s saved catalogue.')}</span>
                <span>{description.length}/700</span>
              </div>
              <button
                type="button"
                onClick={() => void handleDetectiveSearch()}
                disabled={detecting || description.trim().length < 2}
                className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628] transition hover:-translate-y-0.5 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {detecting ? translate('Searching Glacier’s saved catalogue…') : translate('Investigate this memory')}
                {detecting ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <span aria-hidden="true">⌕</span>}
              </button>
              {!signedIn && <p className="mt-3 text-xs leading-5 text-[var(--muted)]">{translate('Movie Detective searches Glacier’s public catalogue without requiring sign-in. Sign in to connect results to your personal Glacier account.')}</p>}
              {detectiveError && <p role="status" className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3 text-xs leading-6 text-[var(--muted)]">{translate(detectiveError)}</p>}
            </div>
          </section>
        </div>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate('A little closer to your taste')}</p>
              <h2 className="mt-2 font-serif text-3xl text-[var(--text)] sm:text-4xl">{translate('Stories shaped around your DNA')}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{translate('These titles share cinematic traits with the movies you have saved and watched.')}</p>
            </div>
            <a href={localizePath('/categories')} className="text-xs font-semibold text-[var(--accent)] hover:underline">{translate('Explore all titles')} ↗</a>
          </div>

          {recommendations.length > 0 ? (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {recommendations.map(({ profile, sharedTags, confidence, matchedFields, title }, index) => (
                <motion.article key={title.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.2) }} className="group min-w-0">
                  <a href={getTitleUrl(title)} className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                    <div className="aspect-[2/3] overflow-hidden rounded-xl border border-[var(--line)] shadow-lg transition duration-300 group-hover:-translate-y-1">
                      {posterFor(title)}
                    </div>
                    <h3 className="mt-3 break-words font-serif text-sm leading-snug text-[var(--text)] group-hover:text-[var(--accent)] sm:text-base"><LocalizedTitle title={title} /></h3>
                  </a>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? profile?.identity_summary_fa : profile?.identity_summary_en) || profile?.source_summary_en || title.short_description}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <span className="rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--muted)]">{translate(confidence === 'strong' ? 'Strong match' : confidence === 'good' ? 'Good match' : 'Early match')}</span>
                    {sharedTags.slice(0, 2).map((tag) => <span key={tag} className="rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--muted)]">{translate(tag)}</span>)}
                  </div>
                  <p className="mt-1 text-[9px] leading-4 text-[var(--muted)]">{translate('Matches across')} {matchedFields.map((field) => translate(personalDNA.find((group) => group.key === field)?.label ?? field)).join(' · ')}</p>
                  {userId && (
                    <button type="button" onClick={() => void toggleFavorite(title.id)} className="favorite-action mt-3 rounded-full border border-[var(--line)] px-3 py-2 text-[10px] font-medium text-[var(--text)] hover:border-[var(--accent)]">
                      {favoriteIds.includes(title.id) ? translate('♥ Saved') : translate('♡ Add to favorites')}
                    </button>
                  )}
                </motion.article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-dashed border-[var(--line)] p-8 text-center">
              <p className="font-serif text-xl text-[var(--text)]">{translate('Your recommendations are waiting.')}</p>
              <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[var(--muted)]">{translate('Add a few titles to your favorites so Glacier can learn what you genuinely like. Recent visits count as weak interest, not as ratings. Suggestions appear when more than one independent trait matches.')}</p>
            </div>
          )}
        </section>


        {signedIn && (
          <section className="mt-10 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate('LIVE PROCESS INSPECTOR')}</p>
                <h2 className="mt-2 font-serif text-2xl text-[var(--text)]">{translate('Movie DNA Debugger')}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{translate('Inspect how your private lists become signals, how the taste profile is weighted, and exactly why catalogue titles are recommended or excluded. This runs in your browser and does not transmit a debug report.')}</p>
              </div>
              <button type="button" onClick={() => setDnaDebugOpen((open) => !open)} className="rounded-full border border-[var(--line)] px-4 py-2 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]">
                {dnaDebugOpen ? translate('Hide diagnostics') : translate('Open diagnostics')}
              </button>
            </div>

            {dnaDebugOpen && (
              <div className="mt-6 space-y-6">
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={dnaDebugBusy || dnaLoading || favoritesLoading || recentLoading} onClick={() => void handleRefreshDnaDebugger()} className="rounded-full bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[#101628] disabled:opacity-50">
                    {dnaDebugBusy ? translate('Refreshing…') : translate('Refresh inputs and DNA')}
                  </button>
                  <button type="button" onClick={() => { setDnaDebugRunCount((count) => count + 1); setDnaDebugStatus('Analysis recomputed from the currently loaded data.') }} className="rounded-full border border-[var(--line)] px-4 py-2.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]">
                    {translate('Re-run analysis')}
                  </button>
                  <button type="button" onClick={() => void handleCopyDnaDebugReport()} className="rounded-full border border-[var(--line)] px-4 py-2.5 text-xs font-semibold text-[var(--text)] hover:border-[var(--accent)]">
                    {translate('Copy full JSON report')}
                  </button>
                </div>
                {dnaDebugStatus && <p role="status" className="rounded-xl border border-[var(--line)] bg-[var(--page)]/60 p-3 text-xs leading-5 text-[var(--muted)]">{dnaDebugStatus}</p>}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {[
                    { label: 'Favorite IDs', value: favoriteIds.length, detail: dnaDebugSources.filter((source) => source.sources.includes('Favorite') && source.resolved).length + ' resolved' },
                    { label: 'Recent-only titles', value: movieTaste.recentOnlyCount, detail: 'Recent views have 18% of favorite affinity' },
                    { label: 'Catalogue scanned', value: movieTaste.diagnostics.catalogueCount, detail: 'Unique titles in the local catalogue' },
                    { label: 'Titles with signals', value: movieTaste.diagnostics.catalogueWithSignals, detail: 'At least one extracted DNA signal' },
                    { label: 'Approved profiles', value: profiles.length, detail: 'Curated records available to this page' },
                  ].map((metric) => (
                    <div key={metric.label} className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-4">
                      <p className="text-2xl font-semibold tabular-nums text-[var(--text)]">{metric.value}</p>
                      <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">{translate(metric.label)}</p>
                      <p className="mt-1 text-[10px] leading-4 text-[var(--muted)]">{metric.detail}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/50 p-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="font-serif text-xl text-[var(--text)]">{translate('Stage 1 · Personal input records')}</h3>
                      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translate('Favorite and recently explored title IDs are resolved against the loaded catalogue before signal extraction.')}</p>
                    </div>
                    <span className="text-xs text-[var(--muted)]">{dnaDebugSources.length} {translate('source records')}</span>
                  </div>
                  <label className="mt-4 block text-xs text-[var(--muted)]">
                    {translate('Search title, ID, signal or exclusion reason')}
                    <input value={dnaDebugQuery} onChange={(event) => setDnaDebugQuery(event.target.value)} placeholder={translate('Filter diagnostics…')} className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]" />
                  </label>
                  <div className="mt-4 space-y-2">
                    {filteredDnaDebugSources.length ? filteredDnaDebugSources.map((source) => (
                      <details key={source.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                        <summary className="cursor-pointer text-xs font-medium text-[var(--text)]">
                          {source.displayTitle} · {source.sources.join(' + ')} · {source.resolved ? source.signalCount + ' signals' : 'ID not found in loaded catalogue'}
                        </summary>
                        <div className="mt-3 grid gap-3 md:grid-cols-2">
                          <div className="space-y-2 text-xs leading-5 text-[var(--muted)]">
                            <p><strong className="text-[var(--text)]">Title ID:</strong> <code>{source.id}</code></p>
                            <p><strong className="text-[var(--text)]">Genre input:</strong> {source.catalogueTitle?.genre || 'Empty'}</p>
                            <p><strong className="text-[var(--text)]">Short description:</strong> {source.catalogueTitle?.short_description || 'Empty'}</p>
                            <p><strong className="text-[var(--text)]">Full description:</strong> {source.catalogueTitle?.full_description || 'Empty'}</p>
                            <p><strong className="text-[var(--text)]">Approved DNA profile:</strong> {source.profile ? 'Found' : 'Not found'}</p>
                            <p><strong className="text-[var(--text)]">Imported source summary:</strong> {source.profile?.source_summary_en || 'Empty'}</p>
                            <p><strong className="text-[var(--text)]">Curated identity summary:</strong> {source.profile?.identity_summary_en || 'Empty'}</p>
                          </div>
                          <div className="space-y-3">
                            <div>
                              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Curator-supplied approved tags</p>
                              {([
                                ['mood_tags', source.profile?.mood_tags ?? []],
                                ['theme_tags', source.profile?.theme_tags ?? []],
                                ['emotional_tags', source.profile?.emotional_tags ?? []],
                                ['story_tags', source.profile?.story_tags ?? []],
                                ['visual_tags', source.profile?.visual_tags ?? []],
                                ['setting_tags', source.profile?.setting_tags ?? []],
                                ['character_tags', source.profile?.character_tags ?? []],
                              ] as Array<[string, string[]]>).map(([field, tags]) => (
                                <p key={field} className="text-xs leading-5 text-[var(--muted)]"><strong className="text-[var(--text)]">{field}:</strong> {tags.length ? tags.join(', ') : '—'}</p>
                              ))}
                            </div>
                            <div>
                              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Raw inferred signals</p>
                              {Object.entries(source.inferredSignals).map(([field, tags]) => (
                                <p key={field} className="text-xs leading-5 text-[var(--muted)]"><strong className="text-[var(--text)]">{field}:</strong> {tags.length ? tags.join(', ') : '—'}</p>
                              ))}
                            </div>
                            <div>
                              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">Final signals sent to ranking</p>
                              {Object.entries(source.finalSignals).map(([field, tags]) => (
                                <p key={field} className="text-xs leading-5 text-[var(--muted)]"><strong className="text-[var(--text)]">{field}:</strong> {tags.length ? tags.join(', ') : '—'}</p>
                              ))}
                            </div>
                          </div>
                        </div>
                      </details>
                    )) : <p className="rounded-xl border border-dashed border-[var(--line)] p-4 text-xs text-[var(--muted)]">{translate('No saved source titles match this filter.')}</p>}
                  </div>
                  <p className="mt-3 text-[10px] leading-5 text-[var(--muted)]">{dnaDebugSources.filter((source) => !source.resolved).length} {translate('saved title IDs could not be resolved against the current catalogue. Those entries cannot contribute signals.')}</p>
                </div>

                <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/50 p-4">
                  <h3 className="font-serif text-xl text-[var(--text)]">{translate('Stage 2 · Aggregated personal DNA')}</h3>
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translate('Each profile signal records the source favorites and recent titles, how common it is in Glacier’s catalogue, and the final weight used by the ranker.')}</p>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="border-b border-[var(--line)] text-[10px] uppercase tracking-[0.1em] text-[var(--muted)]">
                        <tr><th className="p-2">Signal</th><th className="p-2">Category</th><th className="p-2">Favorites</th><th className="p-2">Recent</th><th className="p-2">Catalogue frequency</th><th className="p-2">IDF</th><th className="p-2">Field weight</th><th className="p-2">Final weight</th></tr>
                      </thead>
                      <tbody>
                        {movieTaste.diagnostics.profileSignals.map((signal) => (
                          <tr key={signal.field + ':' + signal.tag} className="border-b border-[var(--line)]/60 last:border-0">
                            <td className="p-2 font-medium text-[var(--text)]">{translate(signal.tag)}</td>
                            <td className="p-2 text-[var(--muted)]">{translate(signal.label)}</td>
                            <td className="p-2 tabular-nums text-[var(--muted)]">{signal.favoriteTitleIds.length}</td>
                            <td className="p-2 tabular-nums text-[var(--muted)]">{signal.recentTitleIds.length}</td>
                            <td className="p-2 tabular-nums text-[var(--muted)]">{signal.documentFrequency} / {movieTaste.diagnostics.catalogueCount}</td>
                            <td className="p-2 tabular-nums text-[var(--muted)]">{signal.inverseDocumentFrequency.toFixed(3)}</td>
                            <td className="p-2 tabular-nums text-[var(--muted)]">{signal.fieldWeight.toFixed(2)}</td>
                            <td className="p-2 tabular-nums font-semibold text-[var(--text)]">{signal.finalWeight.toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="mt-3 rounded-xl bg-[var(--surface)] p-3 font-mono text-[10px] leading-5 text-[var(--muted)]">Signal weight = field weight × inverse document frequency × ln(1 + favorite support + 0.18 × recent support). IDF is higher for traits that occur in fewer catalogue titles.</p>
                  {!movieTaste.diagnostics.profileSignals.length && <p className="mt-3 text-xs text-[var(--muted)]">{translate('No profile signals were produced. Check the source records above to see whether title IDs resolved and descriptions or approved profiles contain usable data.')}</p>}
                </div>

                <div className="rounded-2xl border border-[var(--line)] bg-[var(--page)]/50 p-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="font-serif text-xl text-[var(--text)]">{translate('Stage 3 · Candidate evaluation')}</h3>
                      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{translate('Every catalogue title receives an evaluation, including titles rejected before they appear in your suggestions.')}</p>
                    </div>
                    <label className="text-xs text-[var(--muted)]">
                      {translate('Candidate filter')}
                      <select value={dnaDebugFilter} onChange={(event) => setDnaDebugFilter(event.target.value as 'all' | 'recommended' | 'excluded')} className="ml-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-2 text-xs text-[var(--text)]">
                        <option value="all">{translate('All')}</option>
                        <option value="recommended">{translate('Recommended')}</option>
                        <option value="excluded">{translate('Not shown')}</option>
                      </select>
                    </label>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 text-[10px] text-[var(--muted)]">
                    <span>{filteredDnaDebugCandidates.length} {translate('evaluations')}</span>
                    <span>·</span><span>{movieTaste.diagnostics.candidateEvaluations.filter((candidate) => candidate.status === 'recommended').length} {translate('shown suggestions')}</span>
                    <span>·</span><span>{movieTaste.diagnostics.candidateEvaluations.filter((candidate) => candidate.status === 'qualified_not_selected').length} {translate('qualified but below top six')}</span>
                    <span>·</span><span>{movieTaste.diagnostics.candidateEvaluations.filter((candidate) => candidate.status === 'already_saved').length} {translate('already saved')}</span>
                  </div>
                  <div className="mt-3 space-y-2">
                    {filteredDnaDebugCandidates.slice(0, 40).map((candidate) => {
                      const title = titleById.get(candidate.titleId)
                      return (
                        <details key={candidate.titleId} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs text-[var(--text)]">
                            <span className="font-medium">{title?.title ?? candidate.titleId}</span>
                            <span className="text-[10px] text-[var(--muted)]">{candidate.status} · score {(candidate.score * 100).toFixed(1)}</span>
                          </summary>
                          <div className="mt-3 space-y-2 text-xs leading-5 text-[var(--muted)]">
                            <p><strong className="text-[var(--text)]">Decision:</strong> {candidate.reason}</p>
                            <p><strong className="text-[var(--text)]">Candidate signals ({candidate.candidateSignalCount}):</strong> {candidate.candidateSignals.map((signal) => signal.field + ': ' + signal.tag).join(' · ') || 'None'}</p>
                            <p><strong className="text-[var(--text)]">Matched signals:</strong> {candidate.matchedSignals.map((signal) => signal.field + ': ' + signal.tag).join(' · ') || 'None'}</p>
                            <p><strong className="text-[var(--text)]">Independent evidence groups:</strong> {candidate.independentMatchCount} (minimum 2 to qualify)</p>
                            <p><strong className="text-[var(--text)]">Supported by favorite title IDs:</strong> {candidate.supportingFavorites} · <strong className="text-[var(--text)]">recent-only source IDs:</strong> {candidate.supportingRecent}</p>
                            <p><strong className="text-[var(--text)]">Score components:</strong> candidate coverage {(candidate.candidateCoverage * 100).toFixed(1)}% × 0.45 + profile coverage {(candidate.profileCoverage * 100).toFixed(1)}% × 0.20 + category breadth {(candidate.breadth * 100).toFixed(1)}% × 0.25 + favorite support {(candidate.repeatSupport * 100).toFixed(1)}% × 0.10.</p>
                            {candidate.matchedSignals.length > 0 && (
                              <div className="overflow-x-auto">
                                <table className="w-full min-w-[540px] text-left text-[10px]">
                                  <thead><tr className="border-b border-[var(--line)]"><th className="p-2">Matched trait</th><th className="p-2">Category</th><th className="p-2">Weight</th><th className="p-2">Favorite sources</th><th className="p-2">Recent sources</th></tr></thead>
                                  <tbody>{candidate.matchedSignals.map((signal) => (
                                    <tr key={signal.field + ':' + signal.tag} className="border-b border-[var(--line)]/50 last:border-0">
                                      <td className="p-2">{translate(signal.tag)}</td><td className="p-2">{signal.field}</td><td className="p-2 tabular-nums">{signal.contribution.toFixed(3)}</td>
                                      <td className="p-2">{signal.favoriteTitleIds.map((id) => titleById.get(id)?.title ?? id).join(', ') || '—'}</td>
                                      <td className="p-2">{signal.recentTitleIds.map((id) => titleById.get(id)?.title ?? id).join(', ') || '—'}</td>
                                    </tr>
                                  ))}</tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        </details>
                      )
                    })}
                    {!filteredDnaDebugCandidates.length && <p className="rounded-xl border border-dashed border-[var(--line)] p-4 text-xs text-[var(--muted)]">{translate('No candidate evaluations match these filters.')}</p>}
                    {filteredDnaDebugCandidates.length > 40 && <p className="text-[10px] leading-5 text-[var(--muted)]">{translate('Showing the first 40 matching evaluations. Copy the JSON report for the full candidate list.')}</p>}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--page)]/50 p-3 text-[10px] leading-5 text-[var(--muted)]">
                  <strong className="text-[var(--text)]">{translate('Ranking rule')}:</strong> {translate('A candidate must share at least two genuinely distinct signals across two DNA categories. Equivalent clues (for example, Comedy genre and Funny mood) count as one, not two. When favorites exist, at least one qualifying match must be supported by a favorite; recent-only evidence cannot qualify by itself. Up to six eligible titles are shown.')}
                </div>
              </div>
            )}
          </section>
        )}

        <section className="mt-10 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate('A DATABASE, NOT A GUESS')}</p>
              <h2 className="mt-2 font-serif text-2xl text-[var(--text)]">{translate('Inside Glacier’s Movie DNA library')}</h2>
            </div>
            <span className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs text-[var(--muted)]">{profiles.length} {translate('approved profiles')}</span>
          </div>
          {matches.length > 0 && (
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {matches.map((match, index) => {
                const title = titles.find((item) => item.id === match.title_id)
                const titleName = title
                  ? <LocalizedTitle title={title} />
                  : match.title
                const summary = getCurrentLocale() === 'fa' ? (match.identity_summary_fa || match.source_summary_en) : (match.identity_summary_en || match.source_summary_en || match.short_description)
                const clueList = getCurrentLocale() === 'fa' ? match.scene_clues_fa : match.scene_clues_en
                return (
                  <article key={match.title_id} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--page)]/60">
                    <a
                      href={title ? getTitleUrl(title) : (match.source_url ?? '#')}
                      target={title ? undefined : '_blank'}
                      rel={title ? undefined : 'noreferrer'}
                      className="flex gap-3 p-3"
                    >
                      <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg">
                        {match.poster_url ? <img src={getPosterImageUrl(match.poster_url, 240)} alt="" className="h-full w-full object-cover" loading="lazy" /> : <div className="catalogue-artwork artwork-2 h-full w-full" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">{translate('GLACIER CATALOGUE MATCH')} {index + 1}</p>
                        <h3 className="mt-1 font-serif text-base leading-snug text-[var(--text)]">{titleName}</h3>
                        <p className="mt-2 text-[10px] text-[var(--muted)]">{translate('Relative match')}: {Math.round(match.similarity * 100)}%</p>
                        <p className="mt-1 text-[9px] leading-4 text-[var(--muted)]">{translate('Percentages compare results within this search; they are not probabilities.')}</p>
                      </div>
                    </a>
                    {summary && <p className="px-3 pb-2 text-xs leading-5 text-[var(--muted)]">{summary}</p>}
                    {clueList.length > 0 && <p className="px-3 pb-3 text-[10px] leading-5 text-[var(--muted)]">{clueList.slice(0, 2).join(' · ')}</p>}
                    {match.source_url && <p className="px-3 pb-3 text-[10px] text-[var(--muted)]">{translate('Source')}: <a href={match.source_url} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">{match.source_page_title ?? 'Wikipedia'}</a></p>}
                    <div className="flex flex-wrap gap-1 px-3 pb-3">
                      {[...match.theme_tags, ...match.mood_tags].slice(0, 3).map((tag) => <span key={tag} className="rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--muted)]">{translate(tag)}</span>)}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
