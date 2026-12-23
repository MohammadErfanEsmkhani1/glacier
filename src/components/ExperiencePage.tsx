import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { getTitleUrl, useCatalog, useCatalogReady, type CatalogTitle } from '../lib/catalog'
import { useFavorites } from '../lib/favorites'
import { supabase } from '../lib/supabase'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { getPosterImageUrl } from '../lib/imagekit'
import LocalizedTitle from './LocalizedTitle'
import { buildDetectiveSearchPlan } from '../lib/detectiveSearch'
import { inferMovieDnaSignals, type MovieDnaSignals } from '../lib/movieDnaSignals'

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

const profileFields: Array<{ key: Exclude<keyof MovieDnaSignals, 'genre_tags'>; label: string; weight: number }> = [
  { key: 'theme_tags', label: 'Themes', weight: 3 },
  { key: 'mood_tags', label: 'Moods', weight: 2.4 },
  { key: 'emotional_tags', label: 'Emotional impact', weight: 2 },
  { key: 'story_tags', label: 'Story patterns', weight: 1.8 },
  { key: 'visual_tags', label: 'Visual identity', weight: 1.2 },
  { key: 'setting_tags', label: 'Settings', weight: 1 },
  { key: 'character_tags', label: 'Character patterns', weight: 1 },
]

const dnaDisplayFields: Array<{ key: keyof MovieDnaSignals; label: string; weight: number }> = [
  { key: 'genre_tags', label: 'Genres', weight: 2.6 },
  ...profileFields,
]

function signalsForTitle(title: CatalogTitle | undefined, profile: DnaProfile | undefined): MovieDnaSignals {
  const inferred = inferMovieDnaSignals({
    genre: title?.genre,
    short_description: title?.short_description,
    full_description: title?.full_description,
    identity_summary_en: profile?.identity_summary_en,
    source_summary_en: profile?.source_summary_en,
    scene_clues_en: profile?.scene_clues_en,
  })

  return {
    genre_tags: inferred.genre_tags,
    mood_tags: profile?.mood_tags.length ? profile.mood_tags : inferred.mood_tags,
    theme_tags: profile?.theme_tags.length ? profile.theme_tags : inferred.theme_tags,
    emotional_tags: profile?.emotional_tags.length ? profile.emotional_tags : inferred.emotional_tags,
    story_tags: profile?.story_tags.length ? profile.story_tags : inferred.story_tags,
    visual_tags: profile?.visual_tags.length ? profile.visual_tags : inferred.visual_tags,
    setting_tags: profile?.setting_tags.length ? profile.setting_tags : inferred.setting_tags,
    character_tags: profile?.character_tags.length ? profile.character_tags : inferred.character_tags,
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
  } = useFavorites()

  const [profiles, setProfiles] = useState<DnaProfile[]>([])
  const [dnaLoading, setDnaLoading] = useState(true)
  const [dnaError, setDnaError] = useState('')
  const [description, setDescription] = useState('')
  const [detecting, setDetecting] = useState(false)
  const [detectiveError, setDetectiveError] = useState('')
  const [matches, setMatches] = useState<DetectiveMatch[]>([])

  useEffect(() => {
    let active = true
    const loadApprovedDna = async () => {
      if (!supabase) {
        setDnaError('Experience needs the Supabase database connection.')
        setDnaLoading(false)
        return
      }

      const { data, error } = await supabase
        .from('title_dna')
        .select('title_id,identity_summary_en,identity_summary_fa,mood_tags,theme_tags,emotional_tags,story_tags,visual_tags,setting_tags,character_tags,scene_clues_en,scene_clues_fa,source_summary_en')
        .eq('status', 'approved')

      if (!active) return
      if (error) {
        setDnaError('The Movie DNA library could not be loaded (' + error.code + '): ' + error.message)
        setProfiles([])
      } else {
        setDnaError('')
        setProfiles((data ?? []) as DnaProfile[])
      }
      setDnaLoading(false)
    }

    void loadApprovedDna()
    return () => { active = false }
  }, [])

  const profileByTitleId = useMemo(
    () => new Map(profiles.map((profile) => [profile.title_id, profile] as const)),
    [profiles],
  )

  const ownedIds = useMemo(
    () => new Set([...favoriteIds, ...recentIds]),
    [favoriteIds, recentIds],
  )

  const titleById = useMemo(
    () => new Map(titles.map((title) => [title.id, title] as const)),
    [titles],
  )

  const personalDNA = useMemo(() => {
    const valuesByField = new Map<keyof MovieDnaSignals, Map<string, number>>(
      dnaDisplayFields.map((field) => [field.key, new Map<string, number>()]),
    )

    const addTitleSignals = (titleId: string, multiplier: number) => {
      const signals = signalsForTitle(titleById.get(titleId), profileByTitleId.get(titleId))
      for (const field of dnaDisplayFields) {
        const values = valuesByField.get(field.key)
        for (const tag of signals[field.key]) {
          values?.set(tag, (values.get(tag) ?? 0) + field.weight * multiplier)
        }
      }
    }

    favoriteIds.forEach((titleId) => addTitleSignals(titleId, 3))
    recentIds.forEach((titleId) => addTitleSignals(titleId, 1))

    return dnaDisplayFields.map((field) => ({
      label: field.label,
      tags: [...(valuesByField.get(field.key) ?? new Map()).entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([tag]) => tag),
    })).filter((field) => field.tags.length > 0)
  }, [favoriteIds, recentIds, profileByTitleId, titleById])

  const recommendations = useMemo(() => {
    const weightedTags = new Map<string, number>()
    const addWeighted = (titleId: string, multiplier: number) => {
      const signals = signalsForTitle(titleById.get(titleId), profileByTitleId.get(titleId))
      for (const field of dnaDisplayFields) {
        for (const tag of signals[field.key]) {
          weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + field.weight * multiplier)
        }
      }
    }

    favoriteIds.forEach((id) => addWeighted(id, 1))
    recentIds.forEach((id) => addWeighted(id, 0.34))
    if (!weightedTags.size) return []

    return titles.flatMap((title) => {
      if (ownedIds.has(title.id)) return []
      const profile = profileByTitleId.get(title.id)
      const signals = signalsForTitle(title, profile)
      const candidateTags = dnaDisplayFields.flatMap((field) => signals[field.key])
      const sharedTags = candidateTags
        .filter((tag, index, list) => list.indexOf(tag) === index && weightedTags.has(tag))
        .sort((a, b) => (weightedTags.get(b) ?? 0) - (weightedTags.get(a) ?? 0))
        .slice(0, 3)
      if (!sharedTags.length) return []

      const score = sharedTags.reduce((total, tag) => total + (weightedTags.get(tag) ?? 0), 0)
      return [{ profile, sharedTags, score, title }]
    })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
  }, [favoriteIds, recentIds, profileByTitleId, ownedIds, titleById, titles])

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
  const hasPersonalDNA = personalDNA.length > 0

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
                    <span key={tag} className="rounded-full border border-[var(--line)] bg-[var(--page)] px-3 py-1.5 text-xs text-[var(--text)]">{translate(tag)}</span>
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
                        {group.tags.map((tag) => <span key={tag} className="rounded-lg bg-[var(--page)] px-3 py-2 text-xs text-[var(--text)]">{translate(tag)}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
                <p className="border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">{translate('Built from your favorites and recently watched titles. Your lists stay private to your account. Early signals use catalogue genres and summaries; approved curator tags take priority.')}</p>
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
              {recommendations.map(({ profile, sharedTags, title }, index) => (
                <motion.article key={title.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.2) }} className="group min-w-0">
                  <a href={getTitleUrl(title)} className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                    <div className="aspect-[2/3] overflow-hidden rounded-xl border border-[var(--line)] shadow-lg transition duration-300 group-hover:-translate-y-1">
                      {posterFor(title)}
                    </div>
                    <h3 className="mt-3 break-words font-serif text-sm leading-snug text-[var(--text)] group-hover:text-[var(--accent)] sm:text-base"><LocalizedTitle title={title} /></h3>
                  </a>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? profile?.identity_summary_fa : profile?.identity_summary_en) || profile?.source_summary_en || title.short_description}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {sharedTags.slice(0, 2).map((tag) => <span key={tag} className="rounded-full border border-[var(--line)] px-2 py-1 text-[9px] text-[var(--muted)]">{translate(tag)}</span>)}
                  </div>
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
              <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[var(--muted)]">{translate('Save a few titles and approve more Movie DNA profiles to unlock recommendations that feel personal.')}</p>
            </div>
          )}
        </section>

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
