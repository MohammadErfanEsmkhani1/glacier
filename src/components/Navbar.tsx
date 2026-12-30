import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '../lib/supabase'
import { useSiteBranding } from '../lib/siteStorage'
import LanguageSwitch from './LanguageSwitch'
import HeaderActionsSidebar from './HeaderActionsSidebar'
import { getCurrentLocale, getRoutePath, localizePath, translate } from '../lib/i18n'
import { getLocalizedBrandName } from '../lib/siteStorage'

function HomeIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M11.3 4.6 L4.7 10.1 c-.44.37-.7.92-.7 1.5 V19 a1.6 1.6 0 001.6 1.6 H9v-4.4a3 3 0 016 0v4.4h3.4A1.6 1.6 0 0020 19v-7.4c0-.58-.26-1.13-.7-1.5L12.7 4.6a1.1 1.1 0 00-1.4 0Z" fill="currentColor" />
    </svg>
  )
}

function FilmIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M7 4v16M17 4v16M3 9h4m-4 6h4m10-6h4m-4 6h4" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function BookmarkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M6 4.8A1.8 1.8 0 017.8 3h8.4A1.8 1.8 0 0118 4.8V21l-6-3.8L6 21V4.8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}

function InfoIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path d="M12 11v5m0-8h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function AiDiscoveryIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M8 3c16 5 0 21 16 26M24 3C8 8 24 24 8 29" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  <path d="M10 7h12M9 14h14M9 21h14M10 27h12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity=".55" />
    </svg>
  )
}

const items = [
  { key: 'home', label: 'Home', Icon: HomeIcon },
  { key: 'exhibit', label: 'Recommended movies', Icon: FilmIcon },
  { key: 'visit', label: 'My movies', Icon: BookmarkIcon },
  { key: 'mission', label: 'About', Icon: InfoIcon },
]

type NavbarProps = { mode: 'dark' | 'light'; onToggleMode: () => void }

export default function Navbar({ mode, onToggleMode }: NavbarProps) {
  const branding = useSiteBranding()
  const [active, setActive] = useState('home')
  const [signedIn, setSignedIn] = useState(false)
  const [sessionReady, setSessionReady] = useState(!supabase)

  useEffect(() => {
    if (!supabase) { setSessionReady(true); return }
    let mounted = true
    const syncSession = (session: { user: { id: string } } | null) => {
      if (mounted) { setSignedIn(Boolean(session)); setSessionReady(true) }
    }
    void supabase.auth.getSession().then(({ data }) => syncSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => syncSession(session))
    return () => { mounted = false; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    // HomePage and its sections are lazy-loaded independently from the navbar.
    // Keep this list current as those sections mount or are remounted.
    let sections: HTMLElement[] = []
    let frame = 0

    const updateActive = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const marker = window.innerHeight * 0.45
        const current = sections.reduce<HTMLElement | null>((closest, section) => {
          if (!closest) return section

          const rect = section.getBoundingClientRect()
          const closestRect = closest.getBoundingClientRect()
          const distance = marker < rect.top ? rect.top - marker : marker > rect.bottom ? marker - rect.bottom : 0
          const closestDistance = marker < closestRect.top ? closestRect.top - marker : marker > closestRect.bottom ? marker - closestRect.bottom : 0

          return distance < closestDistance ? section : closest
        }, null)

        if (current) setActive(current.id)
      })
    }

    const refreshSections = () => {
      sections = items
        .map(({ key }) => document.getElementById(key))
        .filter((el): el is HTMLElement => el !== null)
      updateActive()
    }

    refreshSections()
    const sectionObserver = new MutationObserver(refreshSections)
    sectionObserver.observe(document.body, { childList: true, subtree: true })

    window.addEventListener('scroll', updateActive, { passive: true })
    window.addEventListener('resize', updateActive)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      sectionObserver.disconnect()
      window.removeEventListener('scroll', updateActive)
      window.removeEventListener('resize', updateActive)
    }
  }, [])

  const goTo = (key: string) => {
    if (key === 'ai-discovery') {
      window.location.href = localizePath('/ai-discovery', getCurrentLocale())
      return
    }

    if (getRoutePath() !== '/') {
      const destinations: Record<string, string> = {
        home: '/',
        exhibit: '/categories',
        visit: '/login',
        mission: '/#mission',
      }
      window.location.href = localizePath(destinations[key] ?? '/', getCurrentLocale())
      return
    }

    const section = document.getElementById(key)
    if (!section) return

    // Align the selected section itself with the top edge of the viewport.
    // Do not subtract a navbar offset: that was leaving a strip of the previous section visible.
    const targetTop = section.getBoundingClientRect().top + window.scrollY
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: Math.max(0, targetTop), behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  return (
    <header data-preloader-pending={sessionReady ? undefined : 'true'} className="glacier-homebar">
        <a href={localizePath(signedIn ? '/account' : '/register')} aria-label={translate(signedIn ? 'Your account' : 'Sign in or create an account')} className="account-header-link">
          <span className="account-header-label">{translate(signedIn ? 'Your Account' : 'Sign in / Create account ↗')}</span>
          <svg className="account-header-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="3.5" /><path d="M5 20c.7-3.4 3.2-5.2 7-5.2s6.3 1.8 7 5.2" />
          </svg>
        </a>
      <div className="glacier-homebar-dock-group">
        <motion.nav
          aria-label={translate("Primary navigation")}
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="glacier-homebar-nav inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.075] px-2.5 py-1.5 shadow-[0_12px_44px_rgba(0,0,0,.4),inset_0_1px_0_rgba(255,255,255,.16)] backdrop-blur-[22px]"
        >
          {items.map(({ key, label, Icon }) => {
            const itemLabel = key === 'mission' ? translate('About Glacier').replace('Glacier', getLocalizedBrandName(branding)) : translate(label);
            const isActive = active === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => goTo(key)}
                aria-label={itemLabel}
                title={itemLabel}
                aria-current={isActive ? 'location' : undefined}
                className={`glacier-focus relative flex h-10 w-[52px] cursor-pointer sm:w-[60px] items-center justify-center rounded-full border-0 bg-transparent transition-colors ${isActive ? 'text-white' : 'text-white/65 hover:text-white'}`}
              >
                {isActive && (
                  <motion.span
                    layoutId="dock-active"
                    className="absolute inset-0 rounded-full border border-white/[0.08] bg-black/30 shadow-[inset_0_1px_0_rgba(255,255,255,.08)]"
                    transition={{ type: 'tween', duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                  />
                )}
                <span className="relative z-10 flex"><Icon /></span>
              </button>
            )
          })}
        </motion.nav>
        <div className="glacier-homebar-discovery-dock inline-flex items-center justify-center rounded-full border border-white/[0.14] bg-white/[0.075] px-2.5 py-1.5 shadow-[0_12px_44px_rgba(0,0,0,.4),inset_0_1px_0_rgba(255,255,255,.16)] backdrop-blur-[22px]">
          <a
            href={localizePath('/ai-discovery', getCurrentLocale())}
            aria-label={translate('AI Discovery')}
            title={translate('AI Discovery')}
            className="glacier-focus relative flex h-10 w-[60px] items-center justify-center rounded-full text-white/65 transition-colors hover:text-white"
          >
            <span className="relative z-10 flex"><AiDiscoveryIcon /></span>
          </a>
        </div>
      </div>
      <div className="glacier-homebar-utilities">
        <LanguageSwitch />
        <button type="button" onClick={onToggleMode} aria-pressed={mode === 'light'} className="theme-control" aria-label={translate(mode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance')} title={translate(mode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance')}>
          <span className="theme-control-icon" aria-hidden="true">
            {mode === 'dark' ? (
              <svg className="theme-control-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <circle cx="12" cy="12" r="3.5" />
                <path d="M12 2.5v2.2m0 14.6v2.2M4.7 4.7l1.6 1.6m11.4 11.4 1.6 1.6M2.5 12h2.2m14.6 0h2.2M4.7 19.3l1.6-1.6m11.4-11.4 1.6-1.6" />
              </svg>
            ) : (
              <svg className="theme-control-symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.2 15.1A8.8 8.8 0 0 1 8.9 3.8 8.9 8.9 0 1 0 20.2 15.1Z" />
              </svg>
            )}
          </span>
          <span className="theme-control-label text-xs font-medium">{translate('Dark/Light mode')}</span>
          <span className={mode === 'light' ? 'theme-track is-on' : 'theme-track'} aria-hidden="true"><span /></span>
        </button>
      </div>
      <HeaderActionsSidebar
        mode={mode}
        onToggleMode={onToggleMode}
        accountHref={localizePath(signedIn ? '/account' : '/register')}
        accountLabel={signedIn ? 'Your Account' : 'Sign in / Create account ↗'}
        accountAriaLabel={translate(signedIn ? 'Your account' : 'Sign in or create an account')}
      />
    </header>
  )
}
