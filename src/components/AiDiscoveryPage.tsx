import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useFavorites } from '../lib/favorites'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { useCatalog, type CatalogTitle } from '../lib/catalog'
import { getAiRecommendations, searchAiTitles, type AiRecommendation, type AiSearchResult } from '../lib/aiDiscovery'
import CatalogTitleCard from './CatalogTitleCard'
import TasteNetwork from './TasteNetwork'

export default function AiDiscoveryPage() {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<AiSearchResult[]>([])
  const [searchError, setSearchError] = useState('')
  const [resultsOpen, setResultsOpen] = useState(false)
  const titles = useCatalog()
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([])
  const [recommendationError, setRecommendationError] = useState('')
  const [loadingRecommendations, setLoadingRecommendations] = useState(false)
  const [refreshingDNA, setRefreshingDNA] = useState(false)
  const [recommendationRefreshVersion, setRecommendationRefreshVersion] = useState(0)
  const { userId, favoriteIds, recentIds, loading, recentLoading, toggleFavorite, refresh: refreshPersonalLists } = useFavorites()

  const seedIds = useMemo(
    () => [...new Set([...favoriteIds, ...recentIds])].slice(0, 30),
    [favoriteIds, recentIds],
  )

  const searchTitles = useMemo(() => {
    const titlesById = new Map(titles.map((title) => [title.id, title]))
    const seen = new Set<string>()
    return results.flatMap((result) => {
      if (seen.has(result.title_id)) return []
      seen.add(result.title_id)
      const catalogTitle = titlesById.get(result.title_id)
      if (catalogTitle) return [catalogTitle]
      // Keep a valid title card for a search match while the shared catalogue
      // is still loading. AI document details are deliberately not displayed.
      const fallback: CatalogTitle = {
        id: result.title_id,
        slug: result.slug,
        title: result.title,
        kind: result.kind,
        year: result.release_year ?? 0,
        genre: result.genre ?? '',
        short_description: result.short_description ?? '',
        full_description: '',
        actors: '',
        director: '',
        poster_url: result.poster_url,
        featured: false,
      }
      return [fallback]
    })
  }, [results, titles])

  useEffect(() => {
    if (!resultsOpen) return
    const previousOverflow = document.body.style.overflow
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setResultsOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [resultsOpen])

  useEffect(() => {
    if (loading || recentLoading) return
    if (!userId || seedIds.length === 0) {
      setRecommendations([])
      setRecommendationError('')
      setRefreshingDNA(false)
      return
    }

    let active = true
    setLoadingRecommendations(true)
    setRecommendationError('')
    void getAiRecommendations(seedIds, seedIds).then((items) => {
      if (active) setRecommendations(items)
    }).catch((error: unknown) => {
      if (active) setRecommendationError(error instanceof Error ? error.message : 'Recommendations could not be loaded.')
    }).finally(() => {
      if (active) {
        setLoadingRecommendations(false)
        setRefreshingDNA(false)
      }
    })
    return () => { active = false }
  }, [userId, loading, recentLoading, seedIds, recommendationRefreshVersion])

  async function refreshDNA() {
    if (!userId || refreshingDNA || loading || recentLoading) return
    setRefreshingDNA(true)
    setRecommendationError('')
    try {
      // Pull the latest saved/recent IDs from Supabase first. Updating the
      // refresh version then reruns the recommendation RPC even when the IDs
      // did not change but the approved AI Library documents did.
      await refreshPersonalLists()
      setRecommendationRefreshVersion((current) => current + 1)
    } catch (error) {
      setRecommendationError(error instanceof Error ? error.message : 'The DNA map could not be refreshed.')
      setRefreshingDNA(false)
    }
  }

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = query.trim()
    if (!cleaned || searching) return

    setSearching(true)
    setSearchError('')
    setResults([])
    setResultsOpen(true)
    try {
      const response = await searchAiTitles(cleaned)
      setResults(response.results)
      if (response.modelError) console.info('AI embedding fallback:', response.modelError)
    } catch (error) {
      setResults([])
      setSearchError(error instanceof Error ? error.message : 'AI search could not be completed.')
    } finally {
      setSearching(false)
    }
  }

  return (
    <main className="min-h-screen px-5 pb-24 pt-36 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">{translate('Detective')}</p>
          <h1 className="mt-4 font-serif text-5xl leading-tight text-[var(--text)] sm:text-6xl">{translate('Find your next story.')}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-[var(--muted)]">{translate('Describe a scene, a character, a plot detail, or simply the kind of story you want. Search works by meaning, not only exact words.')}</p>
        </header>

        <form onSubmit={submitSearch} className="glacier-search-control mx-auto mt-10 max-w-4xl rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 shadow-2xl sm:p-4">
          <label htmlFor="ai-discovery-query" className="sr-only">{translate('Describe what you remember')}</label>
          <textarea
            id="ai-discovery-query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            rows={3}
            maxLength={1200}
            placeholder={translate('For example: a film where a woman discovers that the town repeats the same day...')}
            className="admin-field min-h-28 resize-y border-0 bg-transparent text-base focus:ring-0"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-3">
            <p className="max-w-xl text-xs leading-5 text-[var(--muted)]">{translate("If the AI model isn't available on this device, downloading it may take around 5 minutes.")}</p>
            <button type="submit" disabled={searching || !query.trim()} className="admin-primary min-w-36">
              {searching ? translate('Searching…') : translate('Search')}
            </button>
          </div>
        </form>




        {resultsOpen && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-[#050b15]/80 p-3 backdrop-blur-md sm:p-6"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setResultsOpen(false)
            }}
          >
            <section
              role="dialog"
              aria-modal="true"
              aria-labelledby="ai-search-results-heading"
              className="flex max-h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--page)] shadow-2xl"
            >
              <header className="flex items-center justify-between gap-4 border-b border-[var(--line)] px-5 py-4 sm:px-7">
                <div className="min-w-0">
                  <h2 id="ai-search-results-heading" className="font-serif text-2xl text-[var(--text)] sm:text-3xl">{translate('Search matches')}</h2>
                  {!searching && !searchError && <p className="mt-1 text-xs text-[var(--muted)]">{searchTitles.length} {translate(searchTitles.length === 1 ? 'title' : 'titles')}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => setResultsOpen(false)}
                  aria-label={translate('Close')}
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[var(--line)] text-xl text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
                >×</button>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-7">
                {searching ? (
                  <p role="status" className="py-12 text-center text-sm text-[var(--muted)]">{translate('Searching…')}</p>
                ) : searchError ? (
                  <p role="alert" className="mx-auto max-w-xl rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-6 text-[var(--muted)]">{searchError}</p>
                ) : searchTitles.length > 0 ? (
                  <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:gap-6 lg:grid-cols-6">
                    {searchTitles.map((item, index) => (
                      <CatalogTitleCard
                        key={item.id}
                        item={item}
                        index={index}
                        isFavorite={favoriteIds.includes(item.id)}
                        isSignedIn={Boolean(userId)}
                        toggleFavorite={toggleFavorite}
                      />
                    ))}
                  </div>
                ) : (
                  <p className="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-sm text-[var(--muted)]">{translate('No titles found. Try another search or choose a different category.')}</p>
                )}
              </div>
            </section>
          </div>
        )}

        <section className="mt-20">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            {recommendations.length === 0 ? (
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">{translate('DNA MAPPED')}</p>
                <h2 className="mt-2 font-serif text-3xl text-[var(--text)]">{translate('Your DNA taste')}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{translate('A connected map shaped by the titles you save and explore.')}</p>
              </div>
            ) : <span />}
            {userId && (
              <button
                type="button"
                onClick={() => void refreshDNA()}
                disabled={refreshingDNA || loading || recentLoading}
                className="admin-secondary shrink-0"
              >
                {refreshingDNA ? translate('Refreshing DNA…') : translate('Refresh DNA')}
              </button>
            )}
          </div>

          {!userId
            ? <div className="rounded-2xl border border-[var(--line)] p-6 text-sm text-[var(--muted)]">{translate('Sign in and save a few favourites to start building personal recommendations.')} <a href={localizePath('/login', getCurrentLocale())} className="text-[var(--accent)] underline">{translate('Sign in')}</a></div>
            : seedIds.length === 0
              ? <div className="rounded-2xl border border-[var(--line)] p-6 text-sm text-[var(--muted)]">{translate('Save favourites or visit a few title pages, and recommendations will appear here.')}</div>
              : loadingRecommendations
                ? <p className="text-sm text-[var(--muted)]">{translate('Finding titles that match your taste…')}</p>
                : recommendationError
                  ? <p role="status" className="rounded-xl border border-[var(--line)] p-4 text-sm text-[var(--muted)]">{recommendationError}</p>
                  : recommendations.length > 0
                    ? <TasteNetwork items={recommendations} catalog={titles} />
                    : <p className="max-w-3xl rounded-xl border border-dashed border-[var(--line)] p-4 text-sm leading-6 text-[var(--muted)]">{translate('DNA uses your saved and recently viewed titles as its taste seed, plus approved and indexed AI Library documents. Draft documents are excluded. For new catalogue data, use Build baseline index in AI Library; for individual knowledge entries, choose Approve & index. Then return here and refresh DNA.')}</p>}
        </section>

        <p className="mt-16 border-t border-[var(--line)] pt-5 text-center text-[11px] leading-5 text-[var(--muted)]">{translate('AI Discovery uses a free browser model and Glacier-approved knowledge sources. Search snippets show their original sources.')}</p>

      </div>
    </main>
  )
}
