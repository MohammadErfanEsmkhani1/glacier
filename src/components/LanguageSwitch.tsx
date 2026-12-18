import { getCurrentLocale, getRoutePath, localizePath, translate } from '../lib/i18n'

type Props = { variant?: 'header' | 'footer' }

export default function LanguageSwitch({ variant = 'header' }: Props) {
  const locale = getCurrentLocale()
  const targetLocale = locale === 'fa' ? 'en' : 'fa'
  const routeWithState = getRoutePath() + window.location.search + window.location.hash
  const targetPath = localizePath(routeWithState, targetLocale)

  return (
    <a
      href={targetPath}
      lang={targetLocale === 'fa' ? 'fa' : 'en'}
      dir={targetLocale === 'fa' ? 'rtl' : 'ltr'}
      aria-label={translate(locale === 'fa' ? 'Switch to English' : 'Switch to Persian')}
      title={translate(locale === 'fa' ? 'Switch to English' : 'Switch to Persian')}
      className={variant === 'footer' ? 'language-switch language-switch-footer' : 'language-switch'}
    >
      <span className="language-switch-full">{targetLocale === 'fa' ? 'فارسی' : 'English'}</span>
      <span className="language-switch-compact" aria-hidden="true">{targetLocale === 'fa' ? 'FA' : 'EN'}</span>
    </a>
  )
}
