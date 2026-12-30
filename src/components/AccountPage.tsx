import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { getTitleUrl, useCatalog, useCatalogReady } from '../lib/catalog'
import { useFavorites } from '../lib/favorites'
import { supabase } from '../lib/supabase'
import { getPosterImageSrcSet, getPosterImageUrl } from '../lib/imagekit'
import { useSiteBranding } from '../lib/siteStorage'
import LocalizedTitle from './LocalizedTitle'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'

export default function AccountPage() {
  const branding = useSiteBranding()
  const catalog = useCatalog()
  const catalogReady = useCatalogReady()
  const {
    favoriteIds,
    loading: favoritesLoading,
    error: favoritesError,
    toggleFavorite,
    recentIds,
    recentTitles: personalRecentTitles,
    recentLoading,
  } = useFavorites()
  const [checkingSession, setCheckingSession] = useState(true)
  const [signedIn, setSignedIn] = useState(false)
  const [emailName, setEmailName] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    if (!supabase) {
      setCheckingSession(false)
      return
    }
    let active = true
    const syncSession = (session: { user: { email?: string | null } } | null) => {
      if (!active) return
      setSignedIn(Boolean(session))
      setEmailName(session?.user.email?.split('@')[0] ?? '')
      setCheckingSession(false)
    }
    void supabase.auth.getSession().then(({ data }) => syncSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => syncSession(session))
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const knownTitles = new Map(catalog.map((item) => [item.id, item] as const))
  personalRecentTitles.forEach((item) => {
    const translatedCatalogItem = knownTitles.get(item.id)
    knownTitles.set(item.id, translatedCatalogItem ? { ...item, ...translatedCatalogItem } : item)
  })
  const recentTitles = recentIds.map((id) => knownTitles.get(id)).filter((item) => item !== undefined)
  const favoriteTitles = favoriteIds.map((id) => knownTitles.get(id)).filter((item) => item !== undefined)

  const goBack = () => {
    try {
      const previousPage = new URL(document.referrer)
      if (previousPage.origin === window.location.origin) {
        window.history.back()
        return
      }
    } catch {
      // No usable same-site referrer: return to the homepage.
    }
    window.location.assign(localizePath('/'))
  }

  const logOut = async () => {
    if (!supabase || signingOut) return
    setSigningOut(true)
    setSignOutError('')
    const { error } = await supabase.auth.signOut()
    if (error) {
      setSignOutError('We could not sign you out just now. Please try again.')
      setSigningOut(false)
      return
    }
    window.location.assign(localizePath('/'))
  }

  if (checkingSession) {
    return <main data-preloader-pending="true" className="account-page flex min-h-screen items-center justify-center px-4 pt-28 sm:px-6 sm:pt-32"><p className="text-sm text-[var(--muted)]">{translate('Opening your Glacier account…').replace('Glacier', branding.name)}</p></main>
  }

  if (!signedIn) {
    return (
      <main className="account-page relative flex min-h-screen items-center justify-center px-4 pb-12 pt-28 sm:px-5 sm:pb-16 sm:pt-36">
        <button type="button" onClick={goBack} className="back-navigation-button glacier-focus absolute left-4 top-24 z-10 inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)]/80 px-4 py-2 text-sm font-medium text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--surface)] sm:left-8 sm:top-32">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7" /></svg>
          {translate('Back')}
        </button>
        <section className="account-welcome-card w-full min-w-0 max-w-xl rounded-3xl border border-[var(--line)] p-6 text-center shadow-xl sm:p-12">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--accent)]">{translate("A little place for your favourites")}</p>
          <h1 className="mt-5 break-words font-serif text-3xl leading-tight text-[var(--text)] sm:text-5xl">{translate("Your Glacier account").replace("Glacier", branding.name)}</h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-6 sm:leading-7 text-[var(--muted)]">{translate("Sign in to keep your favourite movies and series together, all in one cosy corner.")}</p>
          <div className="mt-8 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
            <a href={localizePath("/login")} className="glacier-focus inline-flex w-full items-center justify-center rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628] sm:w-auto">{translate("Sign in")}</a>
            <a href={localizePath("/register")} className="glacier-focus inline-flex w-full items-center justify-center rounded-full border border-[var(--line)] px-6 py-3 text-sm font-medium text-[var(--text)] sm:w-auto">{translate("Create account")}</a>
          </div>
        </section>
      </main>
    )
  }

  return (
    <main data-preloader-pending={!catalogReady ? 'true' : undefined} className="account-page min-h-screen w-full min-w-0 overflow-x-clip px-4 pb-20 pt-28 sm:px-8 sm:pb-24 sm:pt-36">
      <div className="mx-auto w-full min-w-0 max-w-6xl">
        <button type="button" onClick={goBack} className="back-navigation-button glacier-focus mb-7 inline-flex min-h-10 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)]/80 px-4 py-2 text-sm font-medium text-[var(--text)] shadow-sm transition hover:border-[var(--accent)] hover:bg-[var(--surface)] sm:mb-8">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7" /></svg>
          {translate('Back')}
        </button>
        <motion.header initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="mx-auto w-full min-w-0 max-w-3xl px-1 text-center">
          <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)] sm:text-xs sm:tracking-[0.25em]">{translate("Your own little corner of Glacier").replace("Glacier", branding.name)}</p>
          <h1 className="mt-3 break-words font-serif text-[clamp(1.8rem,8vw,3rem)] leading-[1.12] text-[var(--text)] sm:text-5xl [overflow-wrap:anywhere]">{translate('Welcome back') + (emailName ? (getCurrentLocale() === 'fa' ? '، ' : ', ') + emailName : '')}</h1>
        </motion.header>

        <section aria-labelledby="account-favorites-heading" className="mt-12 sm:mt-16">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate("Collected by you")}</p>
              <h2 id="account-favorites-heading" className="mt-2 font-serif text-2xl leading-tight text-[var(--text)] sm:text-4xl">{translate('Your favorites')}</h2>
            </div>
            <a href={localizePath("/categories")} className="glacier-focus inline-flex w-full items-center justify-center rounded-full border border-[var(--line)] px-4 py-3 text-center text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)] sm:w-fit sm:px-5 sm:text-sm">{translate('Explore recommendations')} <span aria-hidden="true" className="ml-2">↗</span></a>
          </div>

          <div className="account-welcome-card mt-6 min-w-0 rounded-3xl border border-[var(--line)] p-4 sm:mt-7 sm:p-8">
            {favoritesLoading ? (
              <p className="py-10 text-center text-sm text-[var(--muted)]">{translate('Gathering your favorites…')}</p>
            ) : favoriteTitles.length > 0 ? (
              <div className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 lg:grid-cols-5">
                {favoriteTitles.map((item, index) => (
                  <motion.article key={item.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.24) }} className="group min-w-0">
                    <a href={getTitleUrl(item)} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                      {item.poster_url
                        ? <img src={getPosterImageUrl(item.poster_url, 360)} srcSet={getPosterImageSrcSet(item.poster_url)} sizes="(min-width: 1024px) 202px, (min-width: 768px) calc((100vw - 6rem) / 4), (min-width: 640px) calc((100vw - 5rem) / 3), calc((100vw - 3rem) / 2)" alt={translate('Poster for') + ' ' + item.title} className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover shadow-lg transition duration-300 group-hover:-translate-y-1" loading="lazy" />
                        : <div className={'catalogue-artwork home-artwork artwork-' + (index % 4)}><span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[8px] uppercase tracking-[0.16em] text-white" >{translate(item.kind === 'movie' ? 'Movie' : 'Series')}</span></div>}
                      <h3 className="mt-2 break-words font-serif text-sm leading-snug text-[var(--text)] group-hover:text-[var(--accent)] sm:mt-3 sm:text-lg" ><LocalizedTitle title={item} /></h3>
                    </a>
                    <p className="mt-1 text-[9px] leading-4 text-[var(--muted)] sm:text-[10px]">{item.year} · {item.genre}</p>
                    {item.short_description && <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? item.persianShortDescription : item.short_description) || item.short_description}</p>}
                    <button type="button" aria-pressed="true" onClick={() => void toggleFavorite(item.id)} className="favorite-action mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-full border border-[var(--line)] px-2 py-2 text-center text-[10px] leading-4 font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)] sm:px-3 sm:text-xs">{translate('Remove from favorites')}</button>
                  </motion.article>
                ))}
              </div>
            ) : (
              <div className="mx-auto flex max-w-xl flex-col items-center px-2 py-10 text-center sm:px-4 sm:py-12">
                <span className="grid h-14 w-14 place-items-center rounded-full border border-[var(--line)] bg-[var(--page)] text-[var(--accent)]" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4.8A1.8 1.8 0 017.8 3h8.4A1.8 1.8 0 0118 4.8V21l-6-3.8L6 21V4.8Z" /></svg>
                </span>
                <h3 className="mt-5 font-serif text-xl leading-tight text-[var(--text)] sm:text-2xl">{translate('Your shelf is waiting for its first story.')}</h3>
                <p className="mt-3 text-sm leading-6 sm:leading-7 text-[var(--muted)]">{translate('When a movie or series catches your eye, save it from Explore and it will be waiting here for you.')}</p>
                <a href={localizePath("/categories")} className="mt-6 inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[var(--accent)] px-5 py-3 text-center text-sm font-semibold text-[#101628] transition hover:-translate-y-0.5 hover:brightness-110 sm:w-auto sm:px-6">{translate('Find something to love')}</a>
              </div>
            )}
            {favoritesError && <p role="status" className="mt-5 text-center text-xs text-[var(--muted)]">{translate('Your favorites could not be updated. Please try again.')}</p>}
          </div>
        </section>

        <section aria-labelledby="account-recent-heading" className="mt-10 sm:mt-12">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent)]">{translate("Your viewing trail")}</p>
              <h2 id="account-recent-heading" className="mt-2 font-serif text-3xl text-[var(--text)] sm:text-4xl">{translate('Recently watched')}</h2>
            </div>
          </div>
          <div className="account-welcome-card mt-7 rounded-3xl border border-[var(--line)] p-5 sm:p-8">
            {recentLoading ? (
              <p className="py-10 text-center text-sm text-[var(--muted)]">{translate('Gathering your recently watched titles…')}</p>
            ) : recentTitles.length ? (
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {recentTitles.map((item, index) => (
                  <motion.article key={item.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.24) }} className="group min-w-0">
                    <a href={getTitleUrl(item)} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]">
                      {item.poster_url
                        ? <img src={getPosterImageUrl(item.poster_url, 360)} alt={translate('Poster for') + ' ' + item.title} className="aspect-[2/3] w-full rounded-xl border border-[var(--line)] object-cover shadow-lg transition duration-300 group-hover:-translate-y-1" loading="lazy" />
                        : <div className={'catalogue-artwork home-artwork artwork-' + (index % 4)}><span className="rounded-full border border-white/25 bg-black/20 px-2 py-1 text-[8px] uppercase tracking-[0.16em] text-white">{translate(item.kind === "movie" ? "Movie" : "Series")}</span></div>}
                      <h3 className="mt-3 font-serif text-lg leading-tight text-[var(--text)] group-hover:text-[var(--accent)]"><LocalizedTitle title={item} /></h3>
                    </a>
                    <p className="mt-1 text-[10px] text-[var(--muted)]">{item.year} · {item.genre}</p>
                    {item.short_description && <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--muted)]">{(getCurrentLocale() === 'fa' ? item.persianShortDescription : item.short_description) || item.short_description}</p>}
                    <button
                      type="button"
                      aria-pressed={favoriteIds.includes(item.id)}
                      onClick={() => void toggleFavorite(item.id)}
                      className="favorite-action mt-3 inline-flex min-h-9 w-full items-center justify-center rounded-full border border-[var(--line)] px-3 py-2 text-center text-xs font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)]"
                    >
                      {translate(favoriteIds.includes(item.id) ? '♥ Saved' : '♡ Add to favorites')}
                    </button>
                  </motion.article>
                ))}
              </div>
            ) : (
              <p className="py-10 text-center text-sm leading-6 text-[var(--muted)]">{translate('Titles you open while signed in will appear here, newest first.')}</p>
            )}
          </div>
        </section>

        <section aria-labelledby="account-signout-heading" className="mt-12">
          <div className="flex min-w-0 flex-col gap-5 rounded-3xl border border-[var(--line)] bg-[var(--surface)]/70 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--muted)]">{translate("Whenever you're ready")}</p>
              <h2 id="account-signout-heading" className="mt-2 font-serif text-2xl text-[var(--text)]">{translate('Until next time.')}</h2>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{translate('You can sign out safely. Your saved favorites will be here when you return.')}</p>
            </div>
            <button type="button" onClick={() => void logOut()} disabled={signingOut} className="glacier-focus inline-flex min-h-12 w-full shrink-0 items-center justify-center rounded-full border border-red-400/50 bg-red-500 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-red-950/20 transition hover:-translate-y-0.5 hover:bg-red-600 hover:shadow-red-950/30 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto sm:px-8">{translate(signingOut ? 'Signing out…' : 'Log out')}</button>
          </div>
          {signOutError && <p role="alert" className="mt-3 text-left text-xs text-[var(--muted)] sm:text-right">{translate(signOutError)}</p>}
        </section>
      </div>
    </main>
  )
}
