import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import SiteFooter from './components/SiteFooter'
import SiteHeader from './components/SiteHeader'
import ViewportPreloader from './components/ViewportPreloader'
import { applyPalette, defaultSeo, getPalette, readAllSeo } from './lib/siteStorage'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { installScrollRestoration } from './lib/scrollRestoration'
import { isBackForwardNavigation } from './lib/browserNavigation'
import { refreshPersonalLists } from './lib/personalLists'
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
  if (status === 'denied') return <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 pt-32 text-center"><h1 className="font-serif text-4xl text-[var(--text)]">Administrator access required</h1><p className="mt-4 text-sm leading-6 text-[var(--muted)]">This account does not have permission to access the admin panel.</p><a href="/login?returnTo=%2Fadmin" className="mt-6 rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628]">Go to sign in</a></main>
  return <AdminPage />
}

function App() {
  const [path, setPath] = useState(window.location.pathname)
  const homeHasBeenMounted = useRef(path === '/')
  const [paletteReady, setPaletteReady] = useState(false)
  const [visitReloadKey, setVisitReloadKey] = useState(() => (
    window.location.pathname === '/' && isBackForwardNavigation() ? 1 : 0
  ))
  const [mode, setMode] = useState<Mode>(() => localStorage.getItem('glacier-mode') === 'light' ? 'light' : 'dark')

  useEffect(() => installScrollRestoration(), [])

  useEffect(() => {
    const isKnownPath = path === '/' || specialPaths.includes(path) || /^\/title\/[^/]+$/i.test(path)
    if (isKnownPath) return

    // Keep the existing fallback-to-home behavior, but clean the address bar too.
    window.history.replaceState(window.history.state, '', window.location.origin)
    setPath('/')
  }, [path])

  useEffect(() => {
    document.documentElement.dataset.mode = mode
    localStorage.setItem('glacier-mode', mode)
  }, [mode])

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
    let lastKnownPath = window.location.pathname
    let lastVisitRefreshAt = Number.NEGATIVE_INFINITY

    const refreshHomeVisit = () => {
      if (window.location.pathname !== '/') return

      // Some browsers can report both pageshow and popstate for one traversal.
      // Collapse that pair into a single Visit refresh.
      const now = performance.now()
      if (now - lastVisitRefreshAt < 250) return
      lastVisitRefreshAt = now

      // The key remounts only Visit; refreshPersonalLists fetches both shelves.
      setVisitReloadKey((current) => current + 1)
      void refreshPersonalLists()
    }

    const onPop = (event: PopStateEvent) => {
      const nextPath = window.location.pathname
      const returnedHome = nextPath === '/' && lastKnownPath !== '/'
      lastKnownPath = nextPath
      setPath(nextPath)

      if (returnedHome) {
        refreshHomeVisit()
        const state = event.state as { glacierHomeScrollY?: unknown } | null
        const savedScrollY = typeof state?.glacierHomeScrollY === 'number'
          ? state.glacierHomeScrollY
          : null
        if (savedScrollY !== null) {
          window.requestAnimationFrame(() => {
            window.scrollTo({ top: savedScrollY, left: 0, behavior: 'auto' })
          })
        }
      }
    }

    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && window.location.pathname === '/') {
        lastKnownPath = '/'
        refreshHomeVisit()
      }
    }

    const onDocumentClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented
        || event.button !== 0
        || event.metaKey
        || event.ctrlKey
        || event.shiftKey
        || event.altKey
      ) return

      const target = event.target
      if (!(target instanceof Element)) return
      const anchor = target.closest('a[href]')
      if (!(anchor instanceof HTMLAnchorElement)) return
      if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return
      if (window.location.pathname !== '/') return

      let destination: URL
      try {
        destination = new URL(anchor.href, window.location.href)
      } catch {
        return
      }

      if (
        destination.origin !== window.location.origin
        || !/^\\/title\\/[^/]+$/i.test(destination.pathname)
      ) return

      event.preventDefault()
      if (destination.href === window.location.href) return

      const currentState = window.history.state
      const preservedState = currentState && typeof currentState === 'object' && !Array.isArray(currentState)
        ? currentState as Record<string, unknown>
        : {}
      window.history.replaceState(
        { ...preservedState, glacierHomeScrollY: window.scrollY },
        '',
        window.location.href,
      )
      window.history.pushState(
        { glacierTitlePage: true },
        '',
        destination.pathname + destination.search + destination.hash,
      )

      lastKnownPath = destination.pathname
      setPath(destination.pathname)
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    }

    window.addEventListener('popstate', onPop)
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('click', onDocumentClick)
    return () => {
      active = false
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('click', onDocumentClick)
    }  }, [])

  useEffect(() => {
    let active = true
    const updateSeo = async () => {
      const isNoIndexPage = path === '/privacy-policy' || path === '/terms-of-service' || path === '/admin'
      let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]')
      if (!robots) {
        robots = document.createElement('meta')
        robots.name = 'robots'
        document.head.appendChild(robots)
      }
      robots.content = isNoIndexPage ? 'noindex, follow' : 'index, follow'

      if (path.startsWith('/title/')) return
      const pageKey = path === '/' ? 'home' : path.replace('/', '')
      const isHardCodedPage = pageKey === 'privacy-policy' || pageKey === 'terms-of-service' || pageKey === 'admin'
      let seo = isHardCodedPage ? defaultSeo[pageKey] : (readAllSeo()[pageKey] ?? defaultSeo.home)
      if (!isHardCodedPage && isSupabaseConfigured && supabase) {
        const { data } = await supabase.from('site_pages').select('seo_title,seo_description').eq('slug', pageKey).maybeSingle()
        if (data) seo = { title: data.seo_title, description: data.seo_description }
      }
      if (!active) return
      document.title = seo.title
      let description = document.querySelector<HTMLMetaElement>('meta[name="description"]')
      if (!description) {
        description = document.createElement('meta')
        description.name = 'description'
        document.head.appendChild(description)
      }
      description.content = seo.description
    }
    void updateSeo()
    window.addEventListener('glacier:seo-updated', updateSeo)
    return () => { active = false; window.removeEventListener('glacier:seo-updated', updateSeo) }
  }, [path])

  const onToggleMode = () => setMode((current) => current === 'dark' ? 'light' : 'dark')
  const titleMatch = path.match(/^\/title\/([^/]+)$/i)
  const titleSegment = titleMatch?.[1] ?? null
  const legacyTitleId = titleSegment && /^[0-9a-f-]{36}$/i.test(titleSegment) ? titleSegment : null
  const queryTitleId = new URLSearchParams(window.location.search).get('id')
  const titleId = queryTitleId || legacyTitleId
  const titleSlug = titleId ? undefined : titleSegment || undefined
  const isTitlePage = Boolean(titleMatch)
  const isSpecialPage = specialPaths.includes(path) || isTitlePage

  return (
    <div data-preloader-pending={paletteReady ? undefined : 'true'} className={isSpecialPage ? 'app-shell min-h-screen' : 'site-home min-h-screen'}>
      {path === '/' && <Suspense fallback={<RouteLoadingFallback />}><Navbar mode={mode} onToggleMode={onToggleMode} /></Suspense>}
      {path !== '/' && <SiteHeader mode={mode} onToggleMode={onToggleMode} />}
      {path === '/categories' && <Suspense fallback={<RouteLoadingFallback />}><CategoryPage /></Suspense>}
      {(path === '/login' || path === '/register') && <Suspense fallback={<RouteLoadingFallback />}><AuthPage key={path} initialMode={path === '/register' ? 'register' : 'login'} /></Suspense>}
      {path === '/auth/confirm' && <Suspense fallback={<RouteLoadingFallback />}><AuthConfirmPage /></Suspense>}
      {path === '/account' && <Suspense fallback={<RouteLoadingFallback />}><AccountPage /></Suspense>}
      {path === '/admin' && <Suspense fallback={<RouteLoadingFallback />}><AdminRoute /></Suspense>}
      {path === '/privacy-policy' && <Suspense fallback={<RouteLoadingFallback />}><PrivacyPolicyPage /></Suspense>}
      {path === '/terms-of-service' && <Suspense fallback={<RouteLoadingFallback />}><TermsOfServicePage /></Suspense>}
      {isTitlePage && (titleId || titleSlug) && <Suspense fallback={<RouteLoadingFallback />}><TitlePage titleId={titleId ?? undefined} titleSlug={titleSlug} /></Suspense>}
      {isTitlePage && !titleId && !titleSlug && <main className="flex min-h-screen items-center justify-center px-6 pt-32 text-center"><div><h1 className="font-serif text-4xl text-[var(--text)]">Title link unavailable</h1><p className="mt-4 text-sm text-[var(--muted)]">This link does not contain a valid title slug.</p><a href="/categories" className="mt-6 inline-flex rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628]">Browse the catalogue</a></div></main>}
      {(path === '/' || (isTitlePage && homeHasBeenMounted.current)) && (
        <div hidden={path !== '/'} aria-hidden={path !== '/'}>
          <Suspense fallback={<RouteLoadingFallback />}><HomePage visitReloadKey={visitReloadKey} /></Suspense>
        </div>
      )}
      <SiteFooter />
      <ViewportPreloader mode={mode} />
    </div>
  )
}

export default App
