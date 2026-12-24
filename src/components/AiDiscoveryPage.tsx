import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useFavorites } from '../lib/favorites'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { getAiRecommendations, searchAiTitles, type AiRecommendation, type AiSearchResult, AI_EMBEDDING_MODEL } from '../lib/aiDiscovery'

function titleUrl(slug: string, id: string) {
  return localizePath('/title/' + (slug || id), getCurrentLocale())
}

function Poster({ url, title }: { url: string | null; title: string }) {
  return url
    ? <img src={url} alt={translate('Poster for') + ' ' + title} loading="lazy" className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover" />
    : <div className="catalogue-artwork home-artwork artwork-1 flex aspect-[2/3] items-end rounded-xl p-3"><span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[9px] uppercase tracking-[0.16em] text-white">GLACIER</span></div>
}

function SearchResultCard({ item }: { item: AiSearchResult }) {
  return (
    <article className="grid gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:grid-cols-[112px_1fr]">
      <a href={titleUrl(item.slug, item.title_id)} className="block w-28 max-w-full">
        <Poster url={item.poster_url} title={item.title} />
      </a>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
          <span>{translate(item.kind === 'series' ? 'Series' : 'Movie')}</span>
          {item.release_year && <span>· {item.release_year}</span>}
          {item.genre && <span>· {item.genre}</span>}
        </div>
        <a href={titleUrl(item.slug, item.title_id)} className="mt-1 inline-block font-serif text-xl text-[var(--text)] transition hover:text-[var(--accent)]">{item.title}</a>
        {item.document_title && <p className="mt-1 text-sm font-medium text-[var(--accent)]">{item.document_title}</p>}
        <p className="mt-2 line-clamp-4 text-sm leading-6 text-[var(--muted)]">{item.matched_excerpt || item.content || item.short_description}</p>
        {item.source_url && <a href={item.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs text-[var(--accent)] underline underline-offset-4">{item.source_attribution || item.source_name}</a>}
      </div>
    </article>
  )
}

function RecommendationCard({ item }: { item: AiRecommendation }) {
  return (
    <a href={titleUrl(item.slug, item.title_id)} className="group min-w-0">
      <Poster url={item.poster_url} title={item.title} />
      <h3 className="mt-2 break-words font-serif text-sm leading-snug text-[var(--text)] transition group-hover:text-[var(--accent)]">{item.title}</h3>
      <p className="mt-1 text-xs text-[var(--muted)]">{item.release_year ?? ''}{item.genre ? ' · ' + item.genre : ''}</p>
    </a>
  )
}

export default function AiDiscoveryPage() {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<AiSearchResult[]>([])
  const [searchError, setSearchError] = useState('')
  const [searchNotice, setSearchNotice] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([])
  const [recommendationError, setRecommendationError] = useState('')
  const [loadingRecommendations, setLoadingRecommendations] = useState(false)
  const { userId, favoriteIds, recentIds, loading, recentLoading } = useFavorites()

  const seedIds = useMemo(
    () => [...new Set([...favoriteIds, ...recentIds])].slice(0, 30),
    [favoriteIds, recentIds],
  )

  useEffect(() => {
    if (loading || recentLoading) return
    if (!userId || seedIds.length === 0) {
      setRecommendations([])
      setRecommendationError('')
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
      if (active) setLoadingRecommendations(false)
    })
    return () => { active = false }
  }, [userId, loading, recentLoading, seedIds])

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleaned = query.trim()
    if (!cleaned || searching) return

    setSearching(true)
    setSearchError('')
    setSearchNotice('')
    setHasSearched(true)
    try {
      const response = await searchAiTitles(cleaned)
      setResults(response.results)
      if (response.mode === 'keyword') {
        setSearchNotice(translate('The local model could not load, so this search used keyword matching instead.'))
      } else {
        setSearchNotice(translate('Search completed with the local multilingual model.') + ' · ' + AI_EMBEDDING_MODEL)
      }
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
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">{translate('AI-powered discovery')}</p>
          <h1 className="mt-4 font-serif text-5xl leading-tight text-[var(--text)] sm:text-6xl">{translate('Find your next story.')}</h1>
          <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-[var(--muted)]">{translate('Describe a scene, a character, a plot detail, or simply the kind of story you want. Search works by meaning, not only exact words.')}</p>
        </header>

        <form onSubmit={submitSearch} className="mx-auto mt-10 max-w-4xl rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 shadow-2xl sm:p-4">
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
            <p className="max-w-xl text-xs leading-5 text-[var(--muted)]">{translate('The multilingual model is downloaded only when you search and is cached by the browser for later use.')}</p>
            <button type="submit" disabled={searching || !query.trim()} className="admin-primary min-w-36">
              {searching ? translate('Searching…') : translate('Search with AI')}
            </button>
          </div>
        </form>

        {searchNotice && <p role="status" className="mx-auto mt-4 max-w-4xl text-xs leading-5 text-[var(--muted)]">{searchNotice}</p>}
        {searchError && <p role="alert" className="mx-auto mt-4 max-w-4xl rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-6 text-[var(--muted)]">{searchError}</p>}

        {hasSearched && !searchError && (
          <section className="mt-12">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div><h2 className="font-serif text-3xl text-[var(--text)]">{translate('Search matches')}</h2><p className="mt-1 text-xs text-[var(--muted)]">{results.length} {translate('titles found')}</p></div>
            </div>
            {results.length > 0
              ? <div className="grid gap-4 md:grid-cols-2">{results.map((item) => <SearchResultCard key={item.document_id} item={item} />)}</div>
              : <p className="rounded-2xl border border-dashed border-[var(--line)] p-8 text-center text-sm text-[var(--muted)]">{translate('No approved AI knowledge matched this description yet. The AI Library can be enriched from Admin.')}</p>}
          </section>
        )}

        <section className="mt-20">
          <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">{translate('Personalized')}</p>
            <h2 className="mt-2 font-serif text-3xl text-[var(--text)]">{translate('Picked around your taste')}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">{translate('Recommendations use the movies you saved and recently explored. Your viewing history is used only for your own suggestions.')}</p>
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
                    ? <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 md:grid-cols-6">{recommendations.map((item) => <RecommendationCard key={item.title_id} item={item} />)}</div>
                    : <p className="text-sm text-[var(--muted)]">{translate('There are not enough approved AI descriptions to recommend titles yet.')}</p>}
        </section>

        <p className="mt-16 border-t border-[var(--line)] pt-5 text-center text-[11px] leading-5 text-[var(--muted)]">{translate('AI Discovery uses a free browser model and Glacier-approved knowledge sources. Search snippets show their original sources.')}</p>
        {import.meta.env.VITE_TMDB_ATTRIBUTION_ENABLED === 'true' && <section aria-label="Credits" className="mt-5 flex flex-col items-center gap-2 text-center">
          <a href="https://www.themoviedb.org" target="_blank" rel="noreferrer" aria-label="The Movie Database">
            <img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg" alt="The Movie Database logo" loading="lazy" className="h-7 w-auto" />
          </a>
          <p className="max-w-2xl text-[10px] leading-5 text-[var(--muted)]">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
        </section>}
      </div>
    </main>
  )
}
