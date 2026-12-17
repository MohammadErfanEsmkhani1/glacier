import { getCurrentLocale, localizePath } from '../lib/i18n'
import { translate } from '../lib/i18n'

type Props = { variant?: 'header' | 'footer' }

export default function LanguageSwitch({ variant = 'header' }: Props) {
  const locale = getCurrentLocale()
  const targetLocale = locale === 'fa' ? 'en' : 'fa'
  const pathname = window.location.pathname + window.location.search + window.location.hash
  const targetPath = localizePath(pathname, targetLocale)

  return (
    <a
      href={targetPath}
      lang={targetLocale === 'fa' ? 'fa' : 'en'}
      dir={targetLocale === 'fa' ? 'rtl' : 'ltr'}
      aria-label={translate(locale === 'fa' ? 'Switch to English' : 'Switch to Persian')}
      className={variant === 'footer' ? 'language-switch language-switch-footer' : 'language-switch'}
    >
      {targetLocale === 'fa' ? 'فارسی' : 'English'}
    </a>
  )
}
