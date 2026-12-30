import { getCurrentLocale, getRoutePath, localizePath, translate } from '../lib/i18n'

type Props = { variant?: 'header' | 'footer' | 'sidebar' }

export default function LanguageSwitch({ variant = 'header' }: Props) {
  const locale = getCurrentLocale()
  const targetLocale = locale === 'fa' ? 'en' : 'fa'
  const routeWithState = getRoutePath() + window.location.search + window.location.hash
  const targetPath = localizePath(routeWithState, targetLocale)

  const control = (
    <a
      href={targetPath}
      lang={targetLocale === 'fa' ? 'fa' : 'en'}
      dir={targetLocale === 'fa' ? 'rtl' : 'ltr'}
      aria-label={translate(locale === 'fa' ? 'Switch to English' : 'Switch to Persian')}
      title={translate(locale === 'fa' ? 'Switch to English' : 'Switch to Persian')}
      className={variant === 'footer'
        ? 'language-switch language-switch-footer'
        : variant === 'sidebar'
          ? 'language-switch language-switch-sidebar-button'
          : 'language-switch language-switch-header-button'}
    >
      <span className="language-switch-label" dir="ltr">
        {variant === 'footer' ? (targetLocale === 'fa' ? 'فارسی' : 'English') : 'EN/فا'}
      </span>
    </a>
  )

  return variant === 'footer' ? control : variant === 'sidebar' ? <div className="header-sidebar-language">{control}</div> : <div className="language-tab">{control}</div>
}
