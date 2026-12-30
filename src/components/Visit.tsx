import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import SectionHeading from './SectionHeading'
import { getTitleUrl, useCatalog } from '../lib/catalog'
import { useFavorites } from '../lib/favorites'
import { useSectionCopy, useSiteBranding } from '../lib/siteStorage'
import LocalizedTitle from './LocalizedTitle'
import { getCurrentLocale, localizePath, translate, translateGenres } from '../lib/i18n'
import { getPosterImageSrcSet, getPosterImageUrl } from '../lib/imagekit'

export default function Visit() {
  const isPersian = getCurrentLocale() === 'fa'
  const [isPhoneViewport, setIsPhoneViewport] = useState(() => window.matchMedia('(max-width: 639px)').matches)

  useEffect(() => {
    const phoneQuery = window.matchMedia('(max-width: 639px)')
    const updateViewport = () => setIsPhoneViewport(phoneQuery.matches)
    phoneQuery.addEventListener('change', updateViewport)
    return () => phoneQuery.removeEventListener('change', updateViewport)
  }, [])
  const catalog = useCatalog()
  const {
    userId,
    favoriteIds,
    toggleFavorite,
    loading: favoritesLoading,
    recentIds,
    recentTitles: personalRecentTitles,
    recentLoading: historyLoading,
    refreshing: listsRefreshing,
  } = useFavorites()
  const copy = useSectionCopy('myMovies')
  const dnaInvitationCopy = useSectionCopy('dnaTasteInvitation')
  const branding = useSiteBranding()

  // Prefer account-scoped cached title records so the recent shelf never has
  // to wait for the full catalogue request to finish.
  const knownTitles = new Map(catalog.map((item) => [item.id, item] as const))
  personalRecentTitles.forEach((item) => {
    const translatedCatalogItem = knownTitles.get(item.id)
    knownTitles.set(item.id, translatedCatalogItem ? { ...item, ...translatedCatalogItem } : item)
  })
  const homeShelfLimit = isPhoneViewport ? 4 : 5
  const favoriteTitles = favoriteIds.slice(0, homeShelfLimit).map((id) => knownTitles.get(id)).filter((item) => item !== undefined)
  const recentTitles = recentIds.slice(0, homeShelfLimit).map((id) => knownTitles.get(id)).filter((item) => item !== undefined)
  const signedIn = Boolean(userId)

  const titleGrid = (items: typeof catalog) => (
    <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-5">
      {items.map((item, index) => (
        <article key={item.id} className="min-w-0">
          <a href={getTitleUrl(item)} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
            {item.poster_url ? <img src={getPosterImageUrl(item.poster_url, 360)} srcSet={getPosterImageSrcSet(item.poster_url)} sizes="(min-width: 768px) 176px, (min-width: 640px) calc((100vw - 7rem) / 3), calc((100vw - 4.5rem) / 2)" alt={translate('Poster for') + ' ' + item.title} className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover shadow-lg transition group-hover:-translate-y-1" loading="lazy" decoding="async" /> : <div className={'catalogue-artwork home-artwork artwork-' + (index % 4)}><span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[8px] uppercase tracking-[0.16em] text-white" >{translate(item.kind === 'movie' ? 'Movie' : 'Series')}</span></div>}
            <h3 className="mt-3 font-serif text-lg leading-tight text-[var(--text)] group-hover:text-[var(--accent)]" ><LocalizedTitle title={item} /></h3>
          </a>
          <p className="mt-1 text-[10px] text-[var(--muted)]">{item.year} · {translateGenres(item.genre, item.persianGenre)}</p>
          {item.short_description && <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? item.persianShortDescription : item.short_description) || item.short_description}</p>}
          <button
            type="button"
            aria-pressed={favoriteIds.includes(item.id)}
            onClick={() => void toggleFavorite(item.id)}
            className="favorite-action mt-3 rounded-full border border-[var(--line)] px-3 py-2 text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)]"
          >
            {translate(favoriteIds.includes(item.id) ? '♥ Saved' : '♡ Add to favorites')}
          </button>
        </article>
      ))}
    </div>
  )

  return (
    <section id="visit" data-preloader-pending={favoritesLoading || historyLoading ? 'true' : undefined} className="relative scroll-mt-0 overflow-hidden border-t border-white/[0.07] bg-[#0b1626] px-6 py-24 md:px-10 md:py-32">
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 top-0 h-[30rem] w-[30rem] rounded-full bg-[#78d8ce]/[0.10] blur-[110px]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-48 -left-40 h-[26rem] w-[26rem] rounded-full bg-[#f18f80]/[0.07] blur-[110px]" />
      <div className="relative mx-auto max-w-6xl">
        {!signedIn ? (
          <>
        <SectionHeading
          eyebrow={copy.eyebrow || 'Your personal space'}
          title={copy.title || 'My movies'}
          intro={copy.description || translate("Keep the stories you love close. Your favourites and recently viewed titles will live here when you create an account.")}
        />

        <motion.div
          initial={{ opacity: 0, y: 22 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.65 }}
          className="glacier-panel mx-auto mt-14 grid max-w-5xl overflow-hidden rounded-3xl md:grid-cols-[0.9fr_1.1fr]"
        >
          <div className="relative flex min-h-[300px] flex-col justify-between overflow-hidden bg-[linear-gradient(140deg,#17485a_0%,#1c3b50_52%,#292b49_100%)] p-8 md:p-10">
            <div aria-hidden="true" className="absolute -right-16 -top-16 h-64 w-64 rounded-full border border-[#78d8ce]/25" />
            <div aria-hidden="true" className="absolute -right-5 -top-5 h-44 w-44 rounded-full border border-white/15" />
            <div aria-hidden="true" className="absolute bottom-[-5rem] left-[-3rem] h-52 w-52 rounded-full bg-[#f1bf79]/10 blur-3xl" />
            <div className="relative">
              <span className="inline-flex rounded-full border border-[#78d8ce]/30 bg-[#78d8ce]/10 px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-[#c9f3ec]">{branding.name} {copy.extras?.accountBadge || translate("account")}</span>
              <h3 className="mt-8 max-w-xs font-serif text-4xl leading-tight text-white">{copy.extras?.panelTitle || translate('Your watchlist, all in one place.')}</h3>
            </div>
            <p className="relative mt-8 max-w-xs text-sm leading-6 text-slate-100/75">{copy.extras?.panelDescription || translate('Save films for later and pick up where your discovery journey left off.')}</p>
          </div>

          <div className="flex flex-col justify-center bg-[#142b3b]/60 p-8 md:p-10">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#f18f80]/12 text-[#f5a394]">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20.8 8.7c0 5.1-8.8 10.1-8.8 10.1S3.2 13.8 3.2 8.7A4.2 4.2 0 0111 6.2l1 1 1-1a4.2 4.2 0 017.8 2.5Z" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </div>
              <div><h3 className="text-base font-semibold text-white">{copy.extras?.favoriteTitle || translate('Favourite movies & series')}</h3><p className="mt-1 text-sm leading-6 text-slate-300/70">{copy.extras?.favoriteDescription || translate('Build a personal collection of stories you want to remember.')}</p></div>
            </div>
            <div className="my-7 h-px bg-[#78d8ce]/15" />
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#f1bf79]/12 text-[#f1bf79]">
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.2 2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </div>
              <div><h3 className="text-base font-semibold text-white">{copy.extras?.recentTitle || translate('Recently viewed')}</h3><p className="mt-1 text-sm leading-6 text-slate-300/70">{copy.extras?.recentDescription || translate('Find the titles you explored recently without searching again.')}</p></div>
            </div>
            <a href={localizePath("/register")} className="glacier-focus mt-8 inline-flex w-fit items-center gap-3 rounded-full bg-[#a28dff] px-6 py-3.5 text-sm font-semibold text-[#101628] transition hover:-translate-y-0.5 hover:bg-[#b5a5ff]">
              {copy.extras?.visitorButtonText || translate('Sign in / Create account ↗')}
            </a>
            <p className="mt-5 text-xs leading-5 text-slate-300/55">{copy.extras?.footnote || translate('You can still explore recommendations without an account.')}</p>
          </div>
        </motion.div>
          </>
        ) : (
          <>
            <SectionHeading eyebrow={copy.eyebrow || 'Your personal space'} title={copy.title || 'My movies'} intro={copy.supportingText || 'Your latest watches and favorites, all in one place.'} />
            {listsRefreshing && (
              <div className="mt-4 flex items-center justify-center gap-2 text-xs text-[var(--muted)]" role="status" aria-live="polite">
                <span aria-hidden="true" className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
                {translate('Updating favorites and watch history…')}
              </div>
            )}
            <section aria-labelledby="recently-watched-heading" className="mt-14">
              <div className="mb-6"><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{copy.extras?.recentEyebrow || 'Pick up where you left off'}</p><h3 id="recently-watched-heading" className="mt-2 font-serif text-3xl text-[var(--text)]">{copy.extras?.recentHeading || 'Recently watched'}</h3></div>
              <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)]/60 p-5 sm:p-8">
                {historyLoading ? <p className="py-8 text-center text-sm text-[var(--muted)]">{translate('Loading your titles…')}</p> : recentTitles.length ? titleGrid(recentTitles) : <p className="py-8 text-center text-sm leading-6 text-[var(--muted)]">{copy.extras?.emptyRecentMessage || 'Your recently watched titles will appear here as you visit title pages.'}</p>}
              </div>
            </section>
            <section
              aria-label={translate('DNA Taste invitation')}
              className="relative my-12 overflow-hidden rounded-[2rem] border border-[#4b9f98]/20 bg-[linear-gradient(125deg,#f0faf8_0%,#f2f6fb_52%,#f5f2fb_100%)] px-6 py-8 shadow-[0_24px_70px_rgba(15,35,50,.08)] dark:border-[#78d8ce]/20 dark:bg-[linear-gradient(125deg,#142c3d_0%,#17283a_52%,#282843_100%)] dark:shadow-[0_24px_70px_rgba(0,0,0,.2)] sm:px-10 sm:py-9"
            >
              <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-56 w-56 rounded-full border border-[#4b9f98]/15 dark:border-[#78d8ce]/15" />
              <div aria-hidden="true" className="pointer-events-none absolute -right-1 -top-11 h-40 w-40 rounded-full border border-[#4b9f98]/10 dark:border-[#78d8ce]/10" />
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-12 h-52 w-52 rounded-full bg-[#a28dff]/10 blur-3xl" />
              <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-3xl">
                  <p className="text-[9px] font-semibold uppercase tracking-[.28em] text-[#397e78] dark:text-[#9be2d8]">{dnaInvitationCopy.title || translate('DNA Taste')}</p>
                  <span aria-hidden="true" className="mt-3 block font-serif text-5xl leading-none text-[#397e78]/45 dark:text-[#9be2d8]/60">“</span>
                  <blockquote>
                    <p dir={isPersian ? 'rtl' : 'ltr'} className="max-w-3xl font-serif text-xl italic leading-relaxed text-[#263c4b] dark:text-white sm:text-2xl">
                      {dnaInvitationCopy.description || translate('Find your movie taste with DNA Taste.')}
                    </p>
                  </blockquote>
                </div>
                <a
                  href={localizePath('/ai-discovery?tab=dna')} dir={isPersian ? 'rtl' : 'ltr'}
                  className="glacier-focus inline-flex w-fit shrink-0 items-center justify-center gap-3 rounded-full border border-[#276f69]/20 bg-[#287c74] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(25,90,85,.14)] transition hover:-translate-y-0.5 hover:bg-[#206b64] dark:border-[#b7fff0]/20 dark:bg-[#9be2d8] dark:text-[#102333] dark:shadow-[0_10px_28px_rgba(120,216,206,.18)] dark:hover:bg-[#b7fff0]"
                >
                  {dnaInvitationCopy.buttonText || (isPersian ? 'کاوش در سلیقه‌ی DNA' : translate('Explore DNA Taste'))}
                  <span aria-hidden="true" className="text-base">↗</span>
                </a>
              </div>
            </section>
            <section aria-labelledby="latest-favorites-heading" className="mt-12">
              <div className="mb-6 flex items-end justify-between gap-4">
                <div><p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{copy.extras?.favoritesEyebrow || 'Freshly saved'}</p><h3 id="latest-favorites-heading" className="mt-2 font-serif text-3xl text-[var(--text)]">{copy.extras?.favoritesHeading || 'Recently added to favorites'}</h3></div>
                <a href={localizePath("/account")} className="text-xs font-medium text-[var(--muted)] transition hover:text-[var(--text)]">{copy.extras?.favoritesLinkText || translate('View all ↗')}</a>
              </div>
              <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)]/60 p-5 sm:p-8">
                {favoritesLoading ? <p className="py-8 text-center text-sm text-[var(--muted)]">{translate('Loading your favorites…')}</p> : favoriteTitles.length ? titleGrid(favoriteTitles) : <p className="py-8 text-center text-sm leading-6 text-[var(--muted)]">{copy.extras?.emptyFavoritesMessage || 'Your favorite titles will appear here when you save them from the catalogue.'}</p>}
              </div>
            </section>
          </>
        )}
      </div>
    </section>
  )
}
