import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import LanguageSwitch from './LanguageSwitch'
import { getRoutePath, localizePath, translate } from '../lib/i18n'

type Props = { mode: 'dark' | 'light'; onToggleMode: () => void }

export default function SiteHeader({ mode, onToggleMode }: Props) {
  const [signedIn, setSignedIn] = useState(false)
  const [sessionReady, setSessionReady] = useState(!supabase)

  useEffect(() => {
    if (!supabase) { setSessionReady(true); return }
    let active = true
    const syncSession = (session: { user: { id: string } } | null) => {
      if (active) { setSignedIn(Boolean(session)); setSessionReady(true) }
    }
    void supabase.auth.getSession().then(({ data }) => syncSession(data.session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => syncSession(session))
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  return (
    <header data-preloader-pending={sessionReady ? undefined : 'true'} className="glacier-homebar glacier-pagebar">
      <a href={localizePath(signedIn ? '/account' : '/register')} aria-label={translate(signedIn ? 'Your account' : 'Sign in or create an account')} className="account-header-link">
        <span className="account-header-label">{translate(signedIn ? 'Your Account' : 'Sign in / Create account ↗')}</span>
        <svg className="account-header-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="3.5" /><path d="M5 20c.7-3.4 3.2-5.2 7-5.2s6.3 1.8 7 5.2" />
        </svg>
      </a>
      <nav className="page-header-center" aria-label={translate('Primary navigation')}>
        <a href={localizePath('/')} aria-label={translate('Home')} className="home-header-link"><span aria-hidden="true">⌂</span><span className="home-header-label">{translate("Home")}</span></a>
        <a href={localizePath('/experience')} aria-label={translate('Experience')} className="home-header-link experience-header-link">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.8 14.2 9.8 21.2 12l-7 2.2-2.2 7-2.2-7L2.8 12l7-2.2L12 2.8Z" /></svg>
          <span className="experience-header-label">{translate('Experience')}</span>
        </a>
        {getRoutePath() !== '/experience' && <a href={localizePath('/ai-discovery')} aria-label={translate('AI Discovery')} className="home-header-link">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M12 2.8 14.2 9.8 21.2 12l-7 2.2-2.2 7-2.2-7L2.8 12l7-2.2L12 2.8Z" /></svg>
          <span>{translate('AI Discovery')}</span>
        </a>}
      </nav>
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
    </header>
  )
}
