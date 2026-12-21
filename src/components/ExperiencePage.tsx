import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { getTitleUrl, useCatalog, useCatalogReady, type CatalogTitle } from '../lib/catalog'
import { useFavorites } from '../lib/favorites'
import { supabase } from '../lib/supabase'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { getPosterImageUrl } from '../lib/imagekit'
import LocalizedTitle from './LocalizedTitle'
import { expandDetectiveClues, searchWikipediaFromDescription } from '../lib/wikipedia'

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
  is_wikipedia_result?: boolean
}

const profileFields: Array<{ key: keyof Pick<DnaProfile, 'mood_tags' | 'theme_tags' | 'emotional_tags' | 'story_tags' | 'visual_tags' | 'setting_tags' | 'character_tags'>; label: string; weight: number }> = [
  { key: 'theme_tags', label: 'Themes', weight: 3 },
  { key: 'mood_tags', label: 'Moods', weight: 2.4 },
  { key: 'emotional_tags', label: 'Emotional impact', weight: 2 },
  { key: 'story_tags', label: 'Story patterns', weight: 1.8 },
  { key: 'visual_tags', label: 'Visual identity', weight: 1.2 },
  { key: 'setting_tags', label: 'Settings', weight: 1 },
  { key: 'character_tags', label: 'Character patterns', weight: 1 },
]

function normalizeDetectiveTitle(value: string) {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s*\(\d{4}\s+(?:film|movie)\)\s*$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ')
}

function tagsFor(profile: DnaProfile) {
  return profileFields.flatMap(({ key }) => profile[key] as string[])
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
        .select('title_id,identity_summary_en,identity_summary_fa,mood_tags,theme_tags,emotional_tags,story_tags,visual_tags,setting_tags,character_tags,scene_clues_en,scene_clues_fa')
        .eq('status', 'approved')

      if (!active) return
      if (error) {
        setDnaError('The Movie DNA library is not ready yet. Apply the Experience database migration first.')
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

  const personalDNA = useMemo(() => {
    return profileFields.map((field) => {
      const values = new Map<string, number>()
      for (const titleId of favoriteIds) {
        const profile = profileByTitleId.get(titleId)
        for (const tag of profile?.[field.key] ?? []) values.set(tag, (values.get(tag) ?? 0) + field.weight * 3)
      }
      for (const titleId of recentIds) {
        const profile = profileByTitleId.get(titleId)
        for (const tag of profile?.[field.key] ?? []) values.set(tag, (values.get(tag) ?? 0) + field.weight)
      }
      return {
        label: field.label,
        tags: [...values.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([tag]) => tag),
      }
    }).filter((field) => field.tags.length > 0)
  }, [favoriteIds, recentIds, profileByTitleId])

  const recommendations = useMemo(() => {
    const weightedTags = new Map<string, number>()
    const addWeighted = (profile: DnaProfile | undefined, multiplier: number) => {
      if (!profile) return
      for (const tag of profile.theme_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + 3 * multiplier)
      for (const tag of profile.mood_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + 2.4 * multiplier)
      for (const tag of profile.emotional_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + 2 * multiplier)
      for (const tag of profile.story_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + 1.8 * multiplier)
      for (const tag of profile.visual_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + 1.2 * multiplier)
      for (const tag of profile.setting_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + multiplier)
      for (const tag of profile.character_tags) weightedTags.set(tag, (weightedTags.get(tag) ?? 0) + multiplier)
    }

    favoriteIds.forEach((id) => addWeighted(profileByTitleId.get(id), 1))
    recentIds.forEach((id) => addWeighted(profileByTitleId.get(id), 0.34))
    if (!weightedTags.size) return []

    return profiles.flatMap((profile) => {
      if (ownedIds.has(profile.title_id)) return []
      const title = titles.find((item) => item.id === profile.title_id)
      if (!title) return []

      const sharedTags = tagsFor(profile)
        .filter((tag, index, list) => list.indexOf(tag) === index && weightedTags.has(tag))
        .sort((a, b) => (weightedTags.get(b) ?? 0) - (weightedTags.get(a) ?? 0))
        .slice(0, 3)
      if (!sharedTags.length) return []

      const score = sharedTags.reduce((total, tag) => total + (weightedTags.get(tag) ?? 0), 0)
      return [{ profile, sharedTags, score, title }]
    })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
  }, [favoriteIds, recentIds, profiles, profileByTitleId, ownedIds, titles])

  const handleDetectiveSearch = async () => {
    if (description.trim().length < 8) {
      setDetectiveError('Add a few more details about the scene or story you remember.')
      return
    }

    setDetecting(true)
    setDetectiveError('')
    setMatches([])
    try {
      let libraryMatches: DetectiveMatch[] = []
      let libraryProblem = ''
      // Keep public Wikipedia search available even if the visitor is signed
      // out or the optional catalogue Edge Function is temporarily offline.
      if (userId && supabase) {
        try {
          const expandedClues = expandDetectiveClues(description.trim())
          const response = await supabase.functions.invoke('experience-engine', {
            body: { action: 'detect', description: expandedClues || description.trim() },
          })
          if (response.error || typeof response.data?.error === 'string') {
            const message = typeof response.data?.error === 'string'
              ? response.data.error
              : response.error?.message ?? 'Glacier catalogue search failed.'
            const status = (response.error as { context?: { status?: number } } | null)?.context?.status
            if (status === 429 || /429|daily|limit/i.test(message)) {
              throw new Error(status === 429 ? "You've reached today's Detective search limit. Please try again tomorrow." : message)
            }
            libraryProblem = message
          } else {
            libraryMatches = (response.data?.matches ?? []) as DetectiveMatch[]
          }
        } catch (invokeProblem) {
          const message = invokeProblem instanceof Error ? invokeProblem.message : 'Glacier catalogue search failed.'
          if (/429|daily|limit/i.test(message)) throw new Error(message)
          libraryProblem = message
        }
      }

      // Live public Wikipedia search is deliberately performed by the page as
      // well as the database search. This still works when an older Edge
      // Function deployment returns no catalogue matches.
      let wikipediaMatches: DetectiveMatch[] = []
      let wikipediaProblem = ''
      try {
        const articles = await searchWikipediaFromDescription(description.trim())
        wikipediaMatches = articles.map((article) => {
          const catalogueTitle = titles.find((item) =>
            normalizeDetectiveTitle(item.title) === normalizeDetectiveTitle(article.pageTitle)
            || normalizeDetectiveTitle(item.title) === normalizeDetectiveTitle(article.pageTitle.replace(/\s*\([^)]*\)\s*$/, ''))
          )
          return {
            title_id: catalogueTitle?.id ?? 'wikipedia-' + article.pageId,
            title: catalogueTitle?.title ?? article.pageTitle.replace(/\s*\(\d{4}\s+(?:film|movie)\)\s*$/i, ''),
            slug: catalogueTitle?.slug ?? '',
            kind: catalogueTitle?.kind ?? article.kind,
            release_year: catalogueTitle?.year ?? article.releaseYear,
            genre: catalogueTitle?.genre ?? '',
            short_description: catalogueTitle?.short_description ?? article.summary,
            poster_url: catalogueTitle?.poster_url ?? null,
            identity_summary_en: '',
            identity_summary_fa: '',
            mood_tags: [],
            theme_tags: [],
            emotional_tags: [],
            story_tags: [],
            visual_tags: [],
            setting_tags: [],
            character_tags: [],
            scene_clues_en: [],
            scene_clues_fa: [],
            source_summary_en: article.summary,
            source_page_title: article.pageTitle,
            source_url: article.pageUrl,
            similarity: article.relevance,
            is_wikipedia_result: true,
          }
        })
      } catch (wikiError) {
        wikipediaProblem = wikiError instanceof Error ? wikiError.message : 'Wikipedia could not be searched right now.'
      }

      const combined = new Map<string, DetectiveMatch>()
      for (const match of libraryMatches) {
        combined.set(normalizeDetectiveTitle(match.title), match)
      }
      for (const match of wikipediaMatches) {
        const key = normalizeDetectiveTitle(match.title)
        const existing = combined.get(key)
        combined.set(key, existing ? {
          ...match,
          ...existing,
          source_summary_en: existing.source_summary_en || match.source_summary_en,
          source_page_title: existing.source_page_title || match.source_page_title,
          source_url: existing.source_url || match.source_url,
          is_wikipedia_result: true,
        } : match)
      }

      const results = [...combined.values()]
        .sort((a, b) => b.similarity - a.similarity)
        .slice(0, 8)
      setMatches(results)
      if (!results.length) {
        const detail = [libraryProblem, wikipediaProblem].filter(Boolean).join(' ')
        setDetectiveError(detail || 'No reliable match was found in Glacier or Wikipedia. Try adding a distinctive scene, character, setting, or story detail.')
      } else if (libraryProblem && wikipediaMatches.length) {
        setDetectiveError('Glacier’s saved library was unavailable, but live Wikipedia results are shown below.')
      }
    } catch (error) {
      setDetectiveError(error instanceof Error ? error.message : 'The Detective could not complete this search.')
    } finally {
      setDetecting(false)
    }
  }

  const signedIn = Boolean(userId)
  const dnaReady = !dnaLoading && !dnaError && profiles.length > 0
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
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Sign in to connect your favorites and recently watched titles to a personal Movie DNA.')}</p>
                <a href={localizePath('/login')} className="mt-5 inline-flex rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[#101628]">{translate('Sign in')}</a>
              </div>
            ) : !dnaReady || !hasPersonalDNA ? (
              <div className="relative z-10 mt-8 rounded-2xl border border-[var(--line)] bg-[var(--page)]/60 p-5">
                <h3 className="font-serif text-xl text-[var(--text)]">{translate('Your DNA is taking shape.')}</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Save or open a few titles, and Glacier will start finding the patterns in your taste.')}</p>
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
                <p className="border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">{translate('Built from your favorites and recently watched titles. Your lists stay private to your account.')}</p>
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
                  <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('Describe a scene, a feeling, or part of the story. Movie Detective searches Glacier’s saved catalogue and then searches Wikipedia live for additional film and series candidates, including titles that have never been imported into Glacier.')}</p>
                </div>
              </div>

              <label className="mt-7 block">
                <span className="mb-2 block text-xs font-medium text-[var(--text)]">{translate('What do you remember?')}</span>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={700}
                  rows={5}
                  disabled={!signedIn || detecting}
                  placeholder={translate('I remember a quiet town where people slowly realize that their memories do not match…')}
                  className="glacier-focus w-full resize-y rounded-2xl border border-[var(--line)] bg-[var(--page)] p-4 text-sm leading-7 text-[var(--text)] outline-none placeholder:text-[var(--muted)] disabled:opacity-60"
                />
              </label>
              <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-[var(--muted)]">
                <span>{translate('English and Persian descriptions are supported. Your clue is sent to Wikipedia as a public search query.')}</span>
                <span>{description.length}/700</span>
              </div>
              <button
                type="button"
                onClick={() => void handleDetectiveSearch()}
                disabled={!signedIn || detecting || description.trim().length < 8}
                className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628] transition hover:-translate-y-0.5 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {detecting ? translate('Searching Glacier and Wikipedia…') : translate('Investigate this memory')}
                {detecting ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <span aria-hidden="true">⌕</span>}
              </button>
              {!signedIn && <p className="mt-3 text-xs leading-5 text-[var(--muted)]">{translate('Sign in to use Movie Detective.')}</p>}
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

          {dnaReady && recommendations.length > 0 ? (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {recommendations.map(({ profile, sharedTags, title }, index) => (
                <motion.article key={title.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.2) }} className="group min-w-0">
                  <a href={getTitleUrl(title)} className="block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                    <div className="aspect-[2/3] overflow-hidden rounded-xl border border-[var(--line)] shadow-lg transition duration-300 group-hover:-translate-y-1">
                      {posterFor(title)}
                    </div>
                    <h3 className="mt-3 break-words font-serif text-sm leading-snug text-[var(--text)] group-hover:text-[var(--accent)] sm:text-base"><LocalizedTitle title={title} /></h3>
                  </a>
                  <p className="mt-1 line-clamp-2 text-[10px] leading-5 text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? profile.identity_summary_fa : profile.identity_summary_en) || title.short_description}</p>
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
                        <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">{translate(match.is_wikipedia_result ? 'LIVE WIKIPEDIA RESULT' : 'DETECTIVE MATCH')} {index + 1}</p>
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
