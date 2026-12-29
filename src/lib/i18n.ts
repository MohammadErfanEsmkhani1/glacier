import fa from '../locales/fa'
import { translateGenreLabels } from './genreTranslations'

export type Locale = 'en' | 'fa'

// Vite exposes the deployment base at build time. It is '/' locally and
// '/glacier/' for this repository's GitHub Pages project site.
const deploymentBase = import.meta.env.BASE_URL.replace(/\/+$/, '')

function stripDeploymentBase(pathname: string) {
  if (!deploymentBase) return pathname || '/'
  if (pathname === deploymentBase) return '/'
  if (pathname.startsWith(deploymentBase + '/')) {
    return pathname.slice(deploymentBase.length) || '/'
  }
  return pathname || '/'
}

export function getLocaleFromPath(pathname = typeof window === 'undefined' ? '/' : window.location.pathname): Locale {
  const appPath = stripDeploymentBase(pathname)
  return /^\/fa(?:\/|$)/.test(appPath) ? 'fa' : 'en'
}

export function getRoutePath(pathname = typeof window === 'undefined' ? '/' : window.location.pathname) {
  return stripDeploymentBase(pathname).replace(/^\/fa(?=\/|$)/, '') || '/'
}

export function getCurrentLocale(): Locale {
  return getLocaleFromPath()
}

export function localizePath(path: string, locale: Locale = getCurrentLocale()) {
  const withSlash = path.startsWith('/') ? path : '/' + path
  const unprefixed = withSlash.replace(/^\/fa(?=\/|$)/, '') || '/'
  const localizedPath = locale === 'fa'
    ? (unprefixed === '/' ? '/fa' : '/fa' + unprefixed)
    : unprefixed
  return deploymentBase + localizedPath
}

export function translate(value: string) {
  return getCurrentLocale() === 'fa' ? (fa[value] ?? value) : value
}

/** Resolve genres in order: built-in Persian, admin-provided Persian, then English. */
export function translateGenres(value: string, persianValue = '') {
  return translateGenreLabels(value, persianValue, getCurrentLocale(), fa)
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
