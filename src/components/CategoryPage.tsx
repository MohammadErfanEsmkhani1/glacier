import { memo, useMemo, useState, type MouseEvent } from 'react'
import { motion } from 'framer-motion'
import { getTitleUrl, normalizeSearchText, useCatalog, useCatalogReady, type CatalogKind, type CatalogTitle } from '../lib/catalog'
import LocalizedTitle from './LocalizedTitle'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { useSectionCopy, useSectionCopyReady } from '../lib/siteStorage'
import { useFavorites } from '../lib/favorites'
import { getPosterImageSrcSet, getPosterImageUrl } from '../lib/imagekit'

type Filter = 'all' | CatalogKind

type CategoryTitleCardProps = {
  item: CatalogTitle
  index: number
  isFavorite: boolean
  isSignedIn: boolean
  toggleFavorite: (titleId: string) => Promise<boolean>
}

function getCategoryReturnPath() {
  const fallback = localizePath('/')
  try {
    const previousPage = new URL(document.referrer)
    const previousPath = previousPage.pathname.replace(/^\\/fa(?=\\/|$)/, '').replace(/\\/+$/, '') || '/'
    const currentPath = window.location.pathname.replace(/^\\/fa(?=\\/|$)/, '').replace(/\\/+$/, '') || '/'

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
    const previousPath = previousPage.pathname.replace(/^\\/fa(?=\\/|$)/, '').replace(/\\/+$/, '') || '/'
    const currentPath = window.location.pathname.replace(/^\\/fa(?=\\/|$)/, '').replace(/\\/+$/, '') || '/'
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

const CategoryTitleCard = memo(function CategoryTitleCard({
  item,
  index,
  isFavorite,
  isSignedIn,
  toggleFavorite,
}: CategoryTitleCardProps) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: Math.min(index * 0.035, 0.28) }}
      className="group min-w-0"
    >
      <a href={getTitleUrl(item)} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
        {item.poster_url ? (
          <img
            src={getPosterImageUrl(item.poster_url, 360)}
            srcSet={getPosterImageSrcSet(item.poster_url)}
            sizes="(min-width: 1024px) 176px, (min-width: 768px) calc((100vw - 8.5rem) / 4), (min-width: 640px) calc((100vw - 7rem) / 4), calc((100vw - 4.5rem) / 3)"
            alt={translate('Poster for') + ' ' + item.title}
            className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover shadow-lg transition duration-300 group-hover:-translate-y-1"
            loading="lazy"
          />
        ) : (
          <div className={'catalogue-artwork home-artwork artwork-' + (index % 4)}>
            <span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[8px] uppercase tracking-[0.16em] text-white">
              {translate(item.kind === 'movie' ? 'Movie' : 'Series')}
            </span>
          </div>
        )}
        <h3 className="mt-2 min-w-0 break-words font-serif text-xs leading-snug text-[var(--text)] group-hover:text-[var(--accent)] sm:text-sm lg:text-base">
          <LocalizedTitle title={item} />
        </h3>
      </a>
      <p className="mt-1 text-[10px] text-[var(--muted)]">{item.year} · {item.genre}</p>
      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">
        {(getCurrentLocale() === 'fa' ? item.persianShortDescription : item.short_description) || item.short_description}
      </p>
      {isSignedIn ? (
        <button
          type="button"
          aria-pressed={isFavorite}
          onClick={() => void toggleFavorite(item.id)}
          className="favorite-action mt-3 rounded-full border border-[var(--line)] px-3 py-2 text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)]"
        >
          {translate(isFavorite ? '♥ Saved' : '♡ Add to favorites')}
        </button>
      ) : (
        <a href={localizePath("/register")} className="favorite-action mt-3 inline-flex rounded-full border border-[var(--line)] px-3 py-2 text-xs font-medium text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]">
          {translate('Sign in to save')}
        </a>
      )}
    </motion.article>
  )
})


export default function CategoryPage() {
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
        (!term || normalizeSearchText(item.title + ' ' + (item.persianTitle ?? '') + ' ' + item.genre + ' ' + item.year + ' ' + item.short_description + ' ' + (item.persianShortDescription ?? '')).includes(term))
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
          className="mb-7 inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-4 py-2 text-sm text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]"
        >
          <span aria-hidden="true">←</span>
          {translate("Back")}
        </a>
        <motion.header initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-[var(--accent)]">{copy.eyebrow || translate('Glacier catalogue · made for curious minds')}</p>
          <h1 className="mt-4 font-serif text-5xl text-[var(--text)] sm:text-6xl">{copy.title}</h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-[var(--muted)]">{copy.description}</p>
        </motion.header>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter catalogue">
            {([['all', 'Everything'], ['movie', 'Movies'], ['series', 'Series']] as const).map(([value, label]) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className={kind === value ? 'recommendation-filter is-active' : 'recommendation-filter'}>{translate(label)}</button>
            ))}
          </div>
          <label className="flex w-full items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 py-3 sm:max-w-[320px]">
            <span aria-hidden="true" className="text-lg text-[var(--accent)]">⌕</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={translate('Search titles, genres or years')} aria-label={translate('Search the catalogue')} className="glacier-focus w-full bg-transparent text-sm text-[var(--text)] outline-none placeholder:text-[var(--muted)]" />
            {query && <button type="button" onClick={() => setQuery('')} className="text-xs text-[var(--muted)] hover:text-[var(--text)]">{translate('Clear')}</button>}
          </label>
        </div>

        <div className="mt-10 flex items-center justify-between">
          <h2 className="font-serif text-2xl text-[var(--text)]">{heading}</h2>
          <span className="text-xs text-[var(--muted)]">{filtered.length} {translate(filtered.length === 1 ? 'title' : 'titles')}</span>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-4 sm:grid-cols-4 md:gap-6 lg:grid-cols-6">
          {filtered.map((item, index) => (
            <CategoryTitleCard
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
