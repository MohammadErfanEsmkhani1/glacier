import fa from '../locales/fa'

export type Locale = 'en' | 'fa'

export function getLocaleFromPath(pathname = typeof window === 'undefined' ? '/' : window.location.pathname): Locale {
  return /^\/fa(?:\/|$)/.test(pathname) ? 'fa' : 'en'
}

export function getRoutePath(pathname = typeof window === 'undefined' ? '/' : window.location.pathname) {
  return pathname.replace(/^\/fa(?=\/|$)/, '') || '/'
}

export function getCurrentLocale(): Locale {
  return getLocaleFromPath()
}

export function localizePath(path: string, locale: Locale = getCurrentLocale()) {
  const withSlash = path.startsWith('/') ? path : '/' + path
  const unprefixed = withSlash.replace(/^\/fa(?=\/|$)/, '') || '/'
  return locale === 'fa' ? (unprefixed === '/' ? '/fa' : '/fa' + unprefixed) : unprefixed
}

export function translate(value: string) {
  return getCurrentLocale() === 'fa' ? (fa[value] ?? value) : value
}

export function normalizeSearchText(value: string | number | undefined) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .trim()
    .toLocaleLowerCase()
}
