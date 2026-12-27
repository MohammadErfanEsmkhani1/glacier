import { translateAdminText } from '../lib/adminI18n'

export type AdminTab =
  | 'catalogue'
  | 'downloads'
  | 'subtitles'
  | 'people'
  | 'content'
  | 'seo'
  | 'ai-library'
  | 'appearance'

export const adminTabGroups: { label: string; items: [AdminTab, string][] }[] = [
  { label: 'Content', items: [['catalogue', 'Catalogue'], ['people', 'Cast'], ['downloads', 'Download links'], ['subtitles', 'Subtitles']] },
  { label: 'Website', items: [['content', 'Section content'], ['seo', 'Page SEO'], ['appearance', 'Appearance']] },
  { label: 'A.I.', items: [['ai-library', 'AI Library']] },
]

export function isAdminTab(value: unknown): value is AdminTab {
  return typeof value === 'string' && adminTabGroups.some((group) => group.items.some(([key]) => key === value))
}

function AdminTabIcon({ tab }: { tab: AdminTab }) {
  const iconClass = 'h-4 w-4 shrink-0'
  const common = {
    className: iconClass,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    focusable: false as const,
  }

  switch (tab) {
    case 'catalogue':
      return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></svg>
    case 'downloads':
      return <svg {...common}><path d="M12 3v12m0 0 4-4m-4 4-4-4" /><path d="M5 17v3h14v-3" /></svg>
    case 'subtitles':
      return <svg {...common}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M7 10h3m-3 4h3m4-4h3m-3 4h3" /></svg>
    case 'people':
      return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M3.5 20c.4-3 2.2-4.7 5.5-4.7s5.1 1.7 5.5 4.7M16 5.5a3 3 0 0 1 0 5.8M17 15.5c2.1.5 3.3 2 3.5 4.5" /></svg>
    case 'content':
      return <svg {...common}><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v5h5M10 12h5M10 16h5" /></svg>
    case 'seo':
      return <svg {...common}><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
    case 'ai-library':
      return <svg className="h-5 w-5 shrink-0" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M4 26.5h24M6.5 24V9.5l5-2.5 5 2.5V24M16.5 24V5.5l5-2 5 2V24" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9 12h5M9 16h5M19 9h5M19 13h5M19 17h5M8 21h6M18 21h7" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
      </svg>
    case 'appearance':
      return <svg {...common}><path d="M4 7h6m4 0h6M4 17h2m4 0h10" /><circle cx="12" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
  }
}

type Props = {
  activeTab: AdminTab
  onSelect: (tab: AdminTab) => void
  className: string
}

export default function AdminSectionNavigation({ activeTab, onSelect, className }: Props) {
  return (
    <nav className={className} role="tablist" aria-label={translateAdminText("Admin sections")}>
      {adminTabGroups.map((group) => (
        <div key={group.label} className="admin-nav-group">
          <p className="admin-nav-group-label">{translateAdminText(group.label)}</p>
          <div className="admin-nav-group-items">
            {group.items.map(([key, label]) => (
              <span key={key}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === key}
                  aria-current={activeTab === key ? 'page' : undefined}
                  onClick={() => onSelect(key)}
                  className={activeTab === key ? 'admin-nav-item is-active' : 'admin-nav-item'}
                >
                  <span className="admin-nav-item-icon"><AdminTabIcon tab={key} /></span>
                  <span>{translateAdminText(label)}</span>
                  {activeTab === key && <span className="admin-nav-item-indicator" aria-hidden="true" />}
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}
    </nav>
  )
}
