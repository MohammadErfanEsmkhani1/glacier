import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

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
      <a href={signedIn ? '/account' : '/register'} aria-label={signedIn ? 'Your account' : 'Sign in or create an account'} className="account-header-link">
        <span className="account-header-label">{signedIn ? 'Your Account' : 'Sign in / Create account ↗'}</span>
        <svg className="account-header-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="3.5" /><path d="M5 20c.7-3.4 3.2-5.2 7-5.2s6.3 1.8 7 5.2" />
        </svg>
      </a>
      <a href="/" aria-label="Home" className="home-header-link home-header-link-centered"><span aria-hidden="true">⌂</span><span className="home-header-label">Home</span></a>
      <button type="button" onClick={onToggleMode} aria-pressed={mode === 'light'} className="theme-control" aria-label={mode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance'} title={mode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance'}>
        <span className="theme-control-icon" aria-hidden="true">{mode === 'dark' ? '☼' : '☾'}</span>
        <span className="theme-control-label text-xs font-medium">Dark/Light mode</span>
        <span className={mode === 'light' ? 'theme-track is-on' : 'theme-track'} aria-hidden="true"><span /></span>
      </button>
    </header>
  )
}
