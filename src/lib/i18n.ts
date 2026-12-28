import fa from '../locales/fa'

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

const genreTranslations: Record<string, string> = {
  'action': 'اکشن',
  'action & adventure': 'اکشن و ماجراجویی',
  'adventure': 'ماجراجویی',
  'animation': 'انیمیشن',
  'anime': 'انیمه',
  'biography': 'زندگی‌نامه',
  'comedy': 'کمدی',
  'crime': 'جنایی',
  'documentary': 'مستند',
  'drama': 'درام',
  'family': 'خانوادگی',
  'fantasy': 'فانتزی',
  'film-noir': 'نوآر',
  'film noir': 'نوآر',
  'history': 'تاریخی',
  'historical': 'تاریخی',
  'horror': 'ترسناک',
  'music': 'موسیقی',
  'musical': 'موزیکال',
  'mystery': 'معمایی',
  'romance': 'عاشقانه',
  'romantic comedy': 'کمدی عاشقانه',
  'rom-com': 'کمدی عاشقانه',
  'sci-fi': 'علمی‌تخیلی',
  'sci fi': 'علمی‌تخیلی',
  'science fiction': 'علمی‌تخیلی',
  'science-fiction': 'علمی‌تخیلی',
  'sport': 'ورزشی',
  'sports': 'ورزشی',
  'thriller': 'دلهره‌آور',
  'war': 'جنگی',
  'western': 'وسترن',
  'short': 'کوتاه',
  'reality': 'واقع‌نما',
  'reality-tv': 'تلویزیون واقع‌نما',
  'game-show': 'مسابقه تلویزیونی',
  'talk-show': 'برنامه گفت‌وگو',
  'news': 'خبری',
  'tv movie': 'فیلم تلویزیونی',
  'tv-movie': 'فیلم تلویزیونی',
  'superhero': 'ابرقهرمانی',
  'psychological': 'روان‌شناختی',
  'political': 'سیاسی',
  'disaster': 'فاجعه',
  'coming of age': 'بلوغ و رشد',
  'coming-of-age': 'بلوغ و رشد',
  'noir': 'نوآر',
  'war & politics': 'جنگ و سیاست',
}

/**
 * Translate known English genre labels on Persian pages. Unknown genres
 * remain in their original language so newly added catalogue genres are safe.
 */
export function translateGenres(value: string) {
  if (getCurrentLocale() !== 'fa' || !value.trim()) return value

  return value.split(/([,;|/·]+)/).map((part) => {
    if (/^[,;|/·]+$/.test(part)) return part.replace(/,/g, '،')

    const label = part.trim()
    if (!label) return part

    const normalized = label.normalize('NFKC').toLocaleLowerCase()
    const translated = genreTranslations[normalized] ?? fa[label] ?? label
    return part.replace(label, translated)
  }).join('')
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
