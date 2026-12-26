import { useEffect, useState } from 'react'
import { getCurrentLocale, getRoutePath, localizePath, translate } from '../lib/i18n'
import AdminSectionNavigation, { isAdminTab, type AdminTab } from './AdminSectionNavigation'
import LanguageSwitch from './LanguageSwitch'

type Props = {
  mode: 'dark' | 'light'
  onToggleMode: () => void
  accountHref: string
  accountLabel: string
  accountAriaLabel: string
  includeAiDiscovery?: boolean
}

export default function HeaderActionsSidebar({
  mode,
  onToggleMode,
  accountHref,
  accountLabel,
  accountAriaLabel,
  includeAiDiscovery = false,
}: Props) {
  const [open, setOpen] = useState(false)
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('catalogue')
  const locale = getCurrentLocale()
  const isAdminRoute = getRoutePath() === '/admin'

  useEffect(() => {
    if (!isAdminRoute) return

    const syncActiveTab = (event: Event) => {
      const nextTab = (event as CustomEvent<{ tab?: unknown }>).detail?.tab
      if (isAdminTab(nextTab)) setActiveAdminTab(nextTab)
    }
    window.addEventListener('glacier:admin-tab-changed', syncActiveTab)
    return () => window.removeEventListener('glacier:admin-tab-changed', syncActiveTab)
  }, [isAdminRoute])

  const selectAdminTab = (nextTab: AdminTab) => {
    window.dispatchEvent(new CustomEvent('glacier:admin-tab-select', { detail: { tab: nextTab } }))
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="mobile-header-menu">
      <button
        type="button"
        className="mobile-header-menu-trigger"
        aria-label={translate('Open menu')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {open && (
        <div className="header-sidebar-layer">
          <button
            type="button"
            className="header-sidebar-backdrop"
            aria-label={translate('Close')}
            onClick={() => setOpen(false)}
          />
          <aside
            className="header-sidebar-panel"
            role="dialog"
            aria-modal="true"
            aria-label={translate('Menu')}
            dir={locale === 'fa' ? 'rtl' : 'ltr'}
          >
            <div className="header-sidebar-heading">
              <div>
                <p className="header-sidebar-eyebrow">{translate('GLACIER')}</p>
                <h2>{translate('Menu')}</h2>
              </div>
              <button
                type="button"
                className="header-sidebar-close"
                aria-label={translate('Close')}
                onClick={() => setOpen(false)}
              >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>

            <nav className="header-sidebar-links" aria-label={translate('Menu')}>
              <a className="header-sidebar-item" href={accountHref} onClick={() => setOpen(false)} aria-label={accountAriaLabel}>
                <span className="header-sidebar-item-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="3.5" />
                    <path d="M5 20c.7-3.4 3.2-5.2 7-5.2s6.3 1.8 7 5.2" />
                  </svg>
                </span>
                <span>{translate(accountLabel)}</span>
                <span className="header-sidebar-chevron" aria-hidden="true">↗</span>
              </a>

              {includeAiDiscovery && (
                <a className="header-sidebar-item" href={localizePath('/ai-discovery', locale)} onClick={() => setOpen(false)}>
                  <span className="header-sidebar-item-icon" aria-hidden="true">
                    <svg viewBox="0 0 32 32" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                      <path d="M8 3c16 5 0 21 16 26M24 3C8 8 24 24 8 29M10 7h12M9 14h14M9 21h14M10 27h12" />
                    </svg>
                  </span>
                  <span>{translate('AI Discovery')}</span>
                  <span className="header-sidebar-chevron" aria-hidden="true">↗</span>
                </a>
              )}
            </nav>

            {isAdminRoute && (
              <section className="header-sidebar-admin-sections" aria-label="Admin sections">
                <div className="header-sidebar-divider" />
                <p className="header-sidebar-admin-label">Admin sections</p>
                <AdminSectionNavigation
                  activeTab={activeAdminTab}
                  onSelect={selectAdminTab}
                  className="header-sidebar-admin-navigation"
                />
              </section>
            )}

            <div className="header-sidebar-divider" />

            <div className="header-sidebar-settings">
              <div className="header-sidebar-setting">
                <span className="header-sidebar-setting-label">{translate('Language')}</span>
                <LanguageSwitch variant="sidebar" />
              </div>
              <button
                type="button"
                className="header-sidebar-theme"
                onClick={onToggleMode}
                aria-pressed={mode === 'light'}
                aria-label={translate(mode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance')}
              >
                <span className="header-sidebar-theme-copy">
                  <span className="header-sidebar-setting-label">{translate('Appearance')}</span>
                  <span>{translate(mode === 'dark' ? 'Switch to light appearance' : 'Switch to dark appearance')}</span>
                </span>
                <span className={mode === 'light' ? 'header-sidebar-theme-track is-on' : 'header-sidebar-theme-track'} aria-hidden="true">
                  <span />
                </span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}
