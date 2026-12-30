import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import SectionHeading from './SectionHeading'
import { getTitleUrl, useCatalog } from '../lib/catalog'
import { useSectionCopy } from '../lib/siteStorage'
import { useFavorites } from '../lib/favorites'
import { getPosterImageSrcSet, getPosterImageUrl } from '../lib/imagekit'
import LocalizedTitle from './LocalizedTitle'
import { getCurrentLocale, localizePath, translate, translateGenres } from '../lib/i18n'

export default function Exhibit() {
  const [filter, setFilter] = useState<'all' | 'movie' | 'series'>('all')
  const titles = useCatalog().filter((item) => item.featured).sort((a, b) => Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? '')).slice(0, 12)
  const copy = useSectionCopy('recommendations')
  const { userId, favoriteIds, toggleFavorite, error: favoriteError } = useFavorites()
  const visible = useMemo(() => titles.filter((item) => filter === 'all' || item.kind === filter), [titles, filter])

  return (
    <section id="exhibit" className="recommendations-atmosphere scroll-mt-0 px-6 py-24 md:px-10 md:py-32">
      <div className="mx-auto max-w-6xl">
        <SectionHeading eyebrow={copy.eyebrow || 'Explore · selected by Glacier'} title={copy.title} intro={copy.description} />
        <div className="mt-12 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2" aria-label="Filter recommendations">
            {([['all', 'Everything'], ['movie', 'Movies'], ['series', 'Series']] as const).map(([value, label]) => (
              <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className={filter === value ? 'recommendation-filter is-active' : 'recommendation-filter'}>{translate(label)}</button>
            ))}
          </div>
        </div>
        <div className="mt-8 grid grid-cols-3 gap-4 sm:grid-cols-4 md:gap-6 lg:grid-cols-6">
          {visible.map((item, index) => (
            <motion.article key={item.id} initial={{ opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.45, delay: index * 0.045 }} className="group min-w-0">
              <a href={getTitleUrl(item)} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                {item.poster_url ? <img src={getPosterImageUrl(item.poster_url, 360)} srcSet={getPosterImageSrcSet(item.poster_url)} sizes="(min-width: 1024px) 176px, (min-width: 768px) calc((100vw - 9.5rem) / 4), (min-width: 640px) calc((100vw - 7rem) / 4), calc((100vw - 5rem) / 3)" alt={translate('Poster for') + ' ' + item.title} className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover shadow-lg transition group-hover:-translate-y-1" loading="lazy" decoding="async" /> : <div className={'catalogue-artwork home-artwork artwork-' + (index % 4)}><span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[8px] uppercase tracking-[0.16em] text-white">{translate(item.kind === 'movie' ? 'Movie' : 'Series')}</span></div>}
                <h3 className="mt-2 min-w-0 break-words font-serif text-xs leading-snug text-[var(--text)] group-hover:text-[var(--accent)] sm:text-sm lg:text-base"><LocalizedTitle title={item} /></h3>
              </a>
              <p className="mt-1 text-[10px] text-[var(--muted)]">{item.year} · {translateGenres(item.genre, item.persianGenre)}</p>
              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? item.persianShortDescription : item.short_description) || item.short_description}</p>
              {userId ? (
                <button type="button" aria-pressed={favoriteIds.includes(item.id)} onClick={() => void toggleFavorite(item.id)} className="favorite-action mt-3 rounded-full border border-[var(--line)] px-3 py-2 text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)]">
                  {translate(favoriteIds.includes(item.id) ? '♥ Saved' : '♡ Add to favorites')}
                </button>
              ) : (
                <a href={localizePath("/register")} className="favorite-action mt-3 inline-flex rounded-full border border-[var(--line)] px-3 py-2 text-xs font-medium text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--text)]">{translate('Sign in to save')}</a>
              )}
            </motion.article>
          ))}
        </div>
        {favoriteError && <p role="status" className="mt-4 text-xs text-[var(--muted)]">{translate('Favorites could not be updated. Please try again.')}</p>}
        {visible.length === 0 && <p className="mt-8 rounded-2xl border border-dashed border-[var(--line)] p-9 text-center text-sm text-[var(--muted)]">{translate('No titles in this category yet.')}</p>}
        <a href={localizePath("/categories")} className="mx-auto mt-10 flex w-fit rounded-full border border-[var(--line)] px-6 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)]">{copy.buttonText || 'Browse all categories'}</a>
      </div>
    </section>
  )
}
