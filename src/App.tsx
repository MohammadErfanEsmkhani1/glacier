import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import SiteFooter from './components/SiteFooter'
import SiteHeader from './components/SiteHeader'
import ViewportPreloader from './components/ViewportPreloader'
import { applyLanguageFontSettings, applyPalette, defaultSeo, getPalette, loadLanguageFontSettings, readAllSeo } from './lib/siteStorage'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { installScrollRestoration } from './lib/scrollRestoration'
import { refreshPersonalLists } from './lib/personalLists'
import { getLocaleFromPath, getRoutePath, localizePath, translate } from './lib/i18n'
import './index.css'

const Navbar = lazy(() => import('./components/Navbar'))
const HomePage = lazy(() => import('./components/HomePage'))
const CategoryPage = lazy(() => import('./components/CategoryPage'))
const AuthPage = lazy(() => import('./components/AuthPage'))
const AuthConfirmPage = lazy(() => import('./components/AuthConfirmPage'))
const AccountPage = lazy(() => import('./components/AccountPage'))
const AdminPage = lazy(() => import('./components/AdminPage'))
const TitlePage = lazy(() => import('./components/TitlePage'))
const PrivacyPolicyPage = lazy(() => import('./components/PrivacyPolicyPage'))
const TermsOfServicePage = lazy(() => import('./components/TermsOfServicePage'))

function RouteLoadingFallback() {
  return <main data-preloader-pending="true" className="min-h-screen bg-[var(--page)]" aria-hidden="true" />
}

type Mode = 'dark' | 'light'
const specialPaths = ['/categories', '/login', '/register', '/admin', '/account', '/auth/confirm', '/privacy-policy', '/terms-of-service']

function AdminRoute() {
  const [status, setStatus] = useState<'checking' | 'allowed' | 'denied' | 'unconfigured'>('checking')

  useEffect(() => {
    let active = true
    const verifySession = async (session: Session | null) => {
      if (!supabase) {
        if (active) setStatus('unconfigured')
        return
      }
      if (!session) {
        if (active) setStatus('denied')
        return
      }
      const { data, error } = await supabase.rpc('is_glacier_admin')
      if (!active) return
      setStatus(!error && data === true ? 'allowed' : 'denied')
    }

    const checkAdmin = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (active) setStatus('unconfigured')
        return
      }
      const { data, error } = await supabase.auth.getSession()
      if (!active) return
      if (error) {
        setStatus('denied')
        return
      }
      await verifySession(data.session)
    }

    void checkAdmin()
    const subscription = supabase?.auth.onAuthStateChange((_event, session) => {
      // Defer the permission check until the auth callback has returned.
      Promise.resolve().then(() => verifySession(session))
    }).data.subscription
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  if (status === 'checking') return <main data-preloader-pending="true" className="flex min-h-screen items-center justify-center px-6 pt-32 text-sm text-[var(--muted)]">Checking administrator access…</main>
  if (status === 'unconfigured') return <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 pt-32 text-center"><h1 className="font-serif text-4xl text-[var(--text)]">Backend not configured</h1><p className="mt-4 text-sm leading-6 text-[var(--muted)]">Supabase connection details are missing from this deployment. Add the Vercel environment variables and redeploy.</p></main>
  if (status === 'denied') return <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 pt-32 text-center"><h1 className="font-serif text-4xl text-[var(--text)]">Administrator access required</h1><p className="mt-4 text-sm leading-6 text-[var(--muted)]">This account does not have permission to access the admin panel.</p><a href={localizePath("/login?returnTo=%2Fadmin")} className="mt-6 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628]">Go to sign in</a></main>
  return <AdminPage />
}

function App() {
  const [path, setPath] = useState(window.location.pathname)
  const locale = getLocaleFromPath(path)
  const routePath = getRoutePath(path)
  const [paletteReady, setPaletteReady] = useState(false)
  const [visitReloadKey, setVisitReloadKey] = useState(0)
  const [preloaderComplete, setPreloaderComplete] = useState(false)
  const [historyRefreshRequested, setHistoryRefreshRequested] = useState(false)
  const handlePreloaderComplete = useCallback(() => setPreloaderComplete(true), [])
  const [mode, setMode] = useState<Mode>(() => localStorage.getItem('glacier-mode') === 'light' ? 'light' : 'dark')

  useEffect(() => installScrollRestoration(), [])

  useEffect(() => {
    type HistoryReloadWindow = Window & {
      __glacierVisitReloadPending?: boolean
      __glacierCategoryReloadPending?: boolean
    }
    const browserWindow = window as HistoryReloadWindow

    const requestVisitRefresh = () => {
      if (getRoutePath(window.location.pathname) !== '/') {
        browserWindow.__glacierVisitReloadPending = false
        return
      }
      // Remember the request until the page preloader has fully finished.
      setHistoryRefreshRequested(true)
    }

    const requestCategoryRefresh = () => {
      if (getRoutePath(window.location.pathname) !== '/categories') {
        browserWindow.__glacierCategoryReloadPending = false
        return
      }

      // The Category page can be restored from the browser's back-forward
      // cache with its old React snapshot. Reconcile favourites before paint.
      browserWindow.__glacierCategoryReloadPending = false
      void refreshPersonalLists()
    }

    window.addEventListener('glacier:history-refresh', requestVisitRefresh)
    window.addEventListener('glacier:category-history-refresh', requestCategoryRefresh)

    // Reloading.js can detect Back/Forward before React mounts.
    if (browserWindow.__glacierVisitReloadPending) {
      requestVisitRefresh()
    }
    if (browserWindow.__glacierCategoryReloadPending) {
      requestCategoryRefresh()
    }

    return () => {
      window.removeEventListener('glacier:history-refresh', requestVisitRefresh)
      window.removeEventListener('glacier:category-history-refresh', requestCategoryRefresh)
    }
  }, [])

  useEffect(() => {
    if (!historyRefreshRequested || !preloaderComplete || routePath !== '/') return

    // Give the browser another second after the preloader disappears before
    // refreshing the two personal lists and remounting only the Visit section.
    const refreshTimer = window.setTimeout(() => {
      const browserWindow = window as Window & {
        __glacierVisitReloadPending?: boolean
      }
      browserWindow.__glacierVisitReloadPending = false
      setHistoryRefreshRequested(false)
      void refreshPersonalLists()
      setVisitReloadKey((current) => current + 1)
    }, 1000)

    return () => window.clearTimeout(refreshTimer)
  }, [historyRefreshRequested, preloaderComplete, routePath])

  useEffect(() => {
    const isKnownPath = routePath === '/' || specialPaths.includes(routePath) || /^\/title\/[^/]+$/i.test(routePath)
    if (isKnownPath) return

    // Keep the existing fallback-to-home behavior, but preserve the current locale.
    const homePath = localizePath('/', locale)
    window.history.replaceState(window.history.state, '', window.location.origin + homePath)
    setPath(homePath)
  }, [path, routePath, locale])

  useEffect(() => {
    document.documentElement.dataset.mode = mode
    localStorage.setItem('glacier-mode', mode)
  }, [mode])

  useEffect(() => {
    const root = document.documentElement
    root.lang = locale === 'fa' ? 'fa-IR' : 'en'
    root.dir = locale === 'fa' ? 'rtl' : 'ltr'
    root.dataset.locale = locale

    const route = routePath + window.location.search + window.location.hash
    const alternates: Array<[string, string]> = [
      ['en', window.location.origin + localizePath(route, 'en')],
      ['fa-IR', window.location.origin + localizePath(route, 'fa')],
    ]
    for (const [language, href] of alternates) {
      let link = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${language}"]`)
      if (!link) {
        link = document.createElement('link')
        link.rel = 'alternate'
        link.hreflang = language
        document.head.appendChild(link)
      }
      link.href = href
    }
  }, [locale, routePath])

  useEffect(() => {
    let active = true
    const loadFonts = async () => {
      const fonts = await loadLanguageFontSettings()
      if (active) applyLanguageFontSettings(fonts)
    }
    const refreshFonts = () => { void loadFonts() }
    void loadFonts()
    window.addEventListener('glacier:language-fonts-updated', refreshFonts)
    return () => {
      active = false
      window.removeEventListener('glacier:language-fonts-updated', refreshFonts)
    }
  }, [])

  useEffect(() => {
    let active = true
    const loadPalette = async () => {
      try {
        if (isSupabaseConfigured && supabase) {
          const { data, error } = await supabase.from('site_settings').select('palette').eq('id', true).maybeSingle()
          if (active && !error && data?.palette) applyPalette(data.palette)
          else if (active) applyPalette(getPalette())
        } else if (active) applyPalette(getPalette())
      } finally {
        if (active) setPaletteReady(true)
      }
    }
    void loadPalette()
    const onPop = () => setPath(window.location.pathname)
    window.addEventListener('popstate', onPop)
    return () => { active = false; window.removeEventListener('popstate', onPop) }
  }, [])

  useEffect(() => {
    let active = true
    const updateSeo = async () => {
      const isNoIndexPage = routePath === '/privacy-policy' || routePath === '/terms-of-service' || routePath === '/admin'
      let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
      if (!robots) {
        robots = document.createElement('meta')
        robots.name = 'robots'
        document.head.appendChild(robots)
      }
      robots.content = isNoIndexPage ? 'noindex, follow' : 'index, follow'

      if (routePath.startsWith('/title/')) return
      const pageKey = routePath === '/' ? 'home' : routePath.replace('/', '')
      const isHardCodedPage = pageKey === 'privacy-policy' || pageKey === 'terms-of-service' || pageKey === 'admin'
      let seo = isHardCodedPage ? defaultSeo[pageKey] : (readAllSeo()[pageKey] ?? defaultSeo.home)
      if (!isHardCodedPage && isSupabaseConfigured && supabase) {
        const { data } = await supabase.from('site_pages').select('seo_title,seo_description').eq('slug', pageKey).maybeSingle()
        if (data) seo = { title: data.seo_title, description: data.seo_description }
      }
      if (locale === 'fa' && !isHardCodedPage && isSupabaseConfigured && supabase) {
        const { data: translation, error: translationError } = await supabase
          .from('site_page_translations')
          .select('seo_title,seo_description')
          .eq('page_slug', pageKey)
          .eq('language_code', 'fa')
          .maybeSingle()
        if (!translationError && translation) {
          seo = {
            title: translation.seo_title?.trim() ? translation.seo_title : seo.title,
            description: translation.seo_description?.trim() ? translation.seo_description : seo.description,
          }
        } else if (translationError) {
          console.info('Persian SEO metadata is not available yet:', translationError.message)
        }
      }
      if (!active) return
      document.title = translate(seo.title)
      let description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
      if (!description) {
        description = document.createElement('meta')
        description.name = 'description'
        document.head.appendChild(description)
      }
      description.content = translate(seo.description)
    }
    void updateSeo()
    window.addEventListener('glacier:seo-updated', updateSeo)
    return () => { active = false; window.removeEventListener('glacier:seo-updated', updateSeo) }
  }, [path, routePath, locale])

  const onToggleMode = () => setMode((current) => current === 'dark' ? 'light' : 'dark')
  const titleMatch = routePath.match(/^\/title\/([^/]+)$/i)
  const titleSegment = titleMatch?.[1] ?? null
  const legacyTitleId = titleSegment && /^[0-9a-f-]{36}$/i.test(titleSegment) ? titleSegment : null
  const queryTitleId = new URLSearchParams(window.location.search).get('id')
  const titleId = queryTitleId || legacyTitleId
  const titleSlug = titleId ? undefined : titleSegment || undefined
  const isTitlePage = Boolean(titleMatch)
  const isSpecialPage = specialPaths.includes(routePath) || isTitlePage

  return (
    <div data-preloader-pending={paletteReady ? undefined : 'true'} className={isSpecialPage ? 'app-shell min-h-screen' : 'site-home min-h-screen'}>
      {routePath === '/' && <Suspense fallback={<RouteLoadingFallback />}><Navbar mode={mode} onToggleMode={onToggleMode} /></Suspense>}
      {routePath !== '/' && <SiteHeader mode={mode} onToggleMode={onToggleMode} />}
      {routePath === '/categories' && <Suspense fallback={<RouteLoadingFallback />}><CategoryPage /></Suspense>}
      {(routePath === '/login' || routePath === '/register') && <Suspense fallback={<RouteLoadingFallback />}><AuthPage key={routePath} initialMode={routePath === '/register' ? 'register' : 'login'} /></Suspense>}
      {routePath === '/auth/confirm' && <Suspense fallback={<RouteLoadingFallback />}><AuthConfirmPage /></Suspense>}
      {routePath === '/account' && <Suspense fallback={<RouteLoadingFallback />}><AccountPage /></Suspense>}
      {routePath === '/admin' && <Suspense fallback={<RouteLoadingFallback />}><AdminRoute /></Suspense>}
      {routePath === '/privacy-policy' && <Suspense fallback={<RouteLoadingFallback />}><PrivacyPolicyPage /></Suspense>}
      {routePath === '/terms-of-service' && <Suspense fallback={<RouteLoadingFallback />}><TermsOfServicePage /></Suspense>}
      {isTitlePage && (titleId || titleSlug) && <Suspense fallback={<RouteLoadingFallback />}><TitlePage titleId={titleId ?? undefined} titleSlug={titleSlug} /></Suspense>}
      {isTitlePage && !titleId && !titleSlug && <main className="flex min-h-screen items-center justify-center px-6 pt-32 text-center"><div><h1 className="font-serif text-4xl text-[var(--text)]">Title link unavailable</h1><p className="mt-4 text-sm text-[var(--muted)]">This link does not contain a valid title slug.</p><a href={localizePath("/categories", locale)} className="mt-6 inline-flex rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628]">Browse the catalogue</a></div></main>}
      {!isSpecialPage && <Suspense fallback={<RouteLoadingFallback />}><HomePage visitReloadKey={visitReloadKey} /></Suspense>}
      <SiteFooter />
      <ViewportPreloader mode={mode} onComplete={handlePreloaderComplete} />
    </div>
  )
}

export default App
