import AnimatedCount from './AnimatedCount'
import { useMemo, useState, type MouseEvent } from 'react'
import { motion } from 'framer-motion'
import { normalizeSearchText, useCatalog, useCatalogReady, type CatalogKind } from '../lib/catalog'
import { getCurrentLocale, getRoutePath, localizePath, translate, translateGenres } from '../lib/i18n'
import { useSectionCopy, useSectionCopyReady } from '../lib/siteStorage'
import { useFavorites } from '../lib/favorites'
import CatalogTitleCard from './CatalogTitleCard'
import AdSlot from './AdSlot'
import { useAdsEnabled } from '../lib/ads'

type Filter = 'all' | CatalogKind

function getCategoryReturnPath() {
  const fallback = localizePath('/')
  try {
    const previousPage = new URL(document.referrer)
    const previousPath = getRoutePath(previousPage.pathname).replace(/\/+$/, '') || '/'
    const currentPath = getRoutePath(window.location.pathname).replace(/\/+$/, '') || '/'

    if (previousPage.origin !== window.location.origin || previousPath === '/categories' || previousPath === currentPath) {
      return fallback
    }

    return previousPage.pathname + previousPage.search + previousPage.hash
  } catch {
    return fallback
  }
}

function handleCategoryBack(event: MouseEvent<HTMLAnchorElement>) {
  if (window.history.length < 2 || !document.referrer) return

  try {
    const previousPage = new URL(document.referrer)
    const previousPath = previousPage.pathname.replace(/^\/fa(?=\/|$)/, '').replace(/\/+$/, '') || '/'
    const currentPath = window.location.pathname.replace(/^\/fa(?=\/|$)/, '').replace(/\/+$/, '') || '/'
    const canReturnToPreviousPage = previousPage.origin === window.location.origin
      && previousPath !== '/categories'
      && previousPath !== currentPath

    if (canReturnToPreviousPage) {
      event.preventDefault()
      window.history.back()
    }
  } catch {
    // Keep the Home fallback when the referrer cannot be validated.
  }
}

export default function CategoryPage() {
  const isPersian = getCurrentLocale() === 'fa'
  const adsEnabled = useAdsEnabled()
  const [kind, setKind] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const titles = useCatalog()
  const catalogReady = useCatalogReady()
  const copy = useSectionCopy('categories')
  const copyReady = useSectionCopyReady('categories')
  const { userId, favoriteIds, toggleFavorite, loading: favoritesLoading, error: favoriteError } = useFavorites()
  const filtered = useMemo(() => titles
    .filter((item) => {
      const term = normalizeSearchText(query)
      return (kind === 'all' || item.kind === kind) &&
        (!term || normalizeSearchText(item.title + ' ' + (item.persianTitle ?? '') + ' ' + item.genre + ' ' + translateGenres(item.genre, item.persianGenre) + ' ' + item.year + ' ' + item.short_description + ' ' + (item.persianShortDescription ?? '')).includes(term))
    })
    .sort((a, b) => b.year - a.year || (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0) || a.title.localeCompare(b.title)), [titles, kind, query])
  const heading = translate(kind === 'all' ? 'Everything' : kind === 'movie' ? 'Movies' : 'Series')
  const returnPath = getCategoryReturnPath()

  return (
    <main data-preloader-pending={catalogReady && copyReady && !favoritesLoading ? undefined : 'true'} className="min-h-screen px-5 pb-24 pt-36 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <a
          href={returnPath}
          onClick={handleCategoryBack}
          aria-label={translate("Back")}
          className="back-navigation-button mb-7 inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-4 py-2 text-sm text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
        >
          <span aria-hidden="true">←</span>
          {translate("Back")}
        </a>
        <div className="relative">
          <motion.header initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className={adsEnabled ? "min-[1280px]:max-w-[52%]" : ""}>
            <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">{copy.eyebrow || translate('Glacier catalogue · made for curious minds')}</p>
            <h1 className="mt-4 font-serif text-5xl text-[var(--text)] sm:text-6xl">{copy.title}</h1>
            <p className="mt-4 max-w-xl text-sm leading-7 text-[var(--muted)]">{copy.description}</p>
          </motion.header>
          {adsEnabled && <div className={`mt-4 min-[1280px]:absolute min-[1280px]:top-0 min-[1280px]:mt-0 min-[1280px]:w-[46%] ${isPersian ? 'min-[1280px]:left-0' : 'min-[1280px]:right-0'}`}>
            <AdSlot placement="categories-hero" variant="hero" />
          </div>}
        </div>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter catalogue">
            {([['all', 'Everything'], ['movie', 'Movies'], ['series', 'Series']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={kind === value ? 'recommendation-filter is-active' : 'recommendation-filter'}>{translate(label)}</button>
            ))}
          </div>
          <label className="glacier-search-control flex w-full items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-3 sm:max-w-[320px]">
            <span aria-hidden="true" className="text-lg text-[var(--accent)]">⌕</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={translate('Search titles, genres or years')} aria-label={translate('Search the catalogue')} className="glacier-focus w-full bg-transparent text-sm text-[var(--text)] outline-none placeholder:text-[var(--muted)]" />
            {query && <button type="button" onClick={() => setQuery('')} className="text-xs text-[var(--muted)] hover:text-[var(--text)]">{translate('Clear')}</button>}
          </label>
        </div>

        <div className="mt-10 flex items-center justify-between">
          <h2 className="font-serif text-2xl text-[var(--text)]">{heading}</h2>
          <span className="text-xs text-[var(--muted)]"><AnimatedCount value={filtered.length} /> {translate(filtered.length === 1 ? 'title' : 'titles')}</span>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-4 md:gap-6 lg:grid-cols-6">
          {filtered.map((item, index) => (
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
        {favoriteError && <p role="status" className="mt-5 text-xs text-[var(--muted)]">{translate('Favorites could not be updated. Please try again.')}</p>}
        {filtered.length === 0 && <p className="mt-12 rounded-2xl border border-dashed border-[var(--line)] p-10 text-center text-sm text-[var(--muted)]">{translate('No titles found. Try another search or choose a different category.')}</p>}
      </div>
    </main>
  )
}
