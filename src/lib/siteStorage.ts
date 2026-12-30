import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'
import { getCurrentLocale, translate } from './i18n'

export type Palette = 'glacier' | 'aurora' | 'ember'
export type BrandIcon = 'diamond' | 'snowflake' | 'sparkle' | 'star'
export type SiteBranding = { name: string; nameFa: string; icon: BrandIcon; tagline: string }
export type SiteCopy = {
  title: string
  description: string
  eyebrow?: string
  buttonText?: string
  supportingText?: string
  extras?: Record<string, string>
}
export type PageSeo = { title: string; description: string }

export type LanguageCode = 'en' | 'fa'
export type LanguageFontFormat = 'woff2' | 'woff' | 'ttf' | 'otf'
export type LanguageFontRecord = {
  language_code: LanguageCode
  font_url: string
  font_name: string
  storage_path: string
  file_format: LanguageFontFormat
}
export type LanguageFontSettings = { en: LanguageFontRecord | null; fa: LanguageFontRecord | null }

export async function loadLanguageFontSettings(): Promise<LanguageFontSettings> {
  const empty: LanguageFontSettings = { en: null, fa: null }
  if (!isSupabaseConfigured || !supabase) return empty
  try {
    const { data, error } = await supabase
      .from('site_language_fonts')
      .select('language_code,font_url,font_name,storage_path,file_format')
    if (error) {
      console.info('Custom language fonts are not available yet:', error.message)
      return empty
    }
    const settings: LanguageFontSettings = { en: null, fa: null }
    for (const row of (data ?? []) as LanguageFontRecord[]) {
      if (row.language_code === 'en' || row.language_code === 'fa') settings[row.language_code] = row
    }
    return settings
  } catch (error) {
    console.info('Custom language fonts could not be loaded:', error)
    return empty
  }
}

const LANGUAGE_FONT_SETTINGS_TIMEOUT_MS = 5000
const LANGUAGE_FONT_FILE_TIMEOUT_MS = 6500

function resolveWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<T | null> {
  return new Promise((resolve) => {
    let settled = false
    const timeout = window.setTimeout(() => {
      if (settled) return
      settled = true
      resolve(null)
    }, timeoutMs)

    promise.then((value) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      resolve(value)
    }).catch(() => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      resolve(null)
    })
  })
}

/**
 * Prepare both language font faces before the global preloader can disappear.
 * If a font URL is unavailable or too slow, remove only that face and keep the
 * established fallback stack. The timed-out request is never applied later,
 * preventing a visible post-preloader font swap.
 */
export async function prepareLanguageFontSettings(): Promise<void> {
  const empty: LanguageFontSettings = { en: null, fa: null }
  const settings = await resolveWithin(loadLanguageFontSettings(), LANGUAGE_FONT_SETTINGS_TIMEOUT_MS)

  if (!settings) {
    applyLanguageFontSettings(empty)
    return
  }

  applyLanguageFontSettings(settings)

  const loadFace = async (font: LanguageFontRecord | null, sample: string) => {
    if (!font?.font_url || !document.fonts) return true
    const faces = await resolveWithin(
      document.fonts.load('400 16px "GlacierScriptAware"', sample),
      LANGUAGE_FONT_FILE_TIMEOUT_MS,
    )
    return Boolean(faces?.length && faces.every((face) => face.status === 'loaded'))
  }

  // Warm both language faces so switching between English and Persian never
  // triggers a delayed custom-font download after the page is already visible.
  const [englishReady, persianReady] = await Promise.all([
    loadFace(settings.en, 'Glacier discovery'),
    loadFace(settings.fa, 'گلیشر، کشف فیلم و سریال'),
  ])

  const readySettings: LanguageFontSettings = {
    en: englishReady ? settings.en : null,
    fa: persianReady ? settings.fa : null,
  }

  if (readySettings.en !== settings.en || readySettings.fa !== settings.fa) {
    applyLanguageFontSettings(readySettings)
  }
}

export function applyLanguageFontSettings(settings: LanguageFontSettings) {
  const formatForCss: Record<LanguageFontFormat, string> = {
    woff2: 'woff2',
    woff: 'woff',
    ttf: 'truetype',
    otf: 'opentype',
  }

  // The font face family is shared, but each uploaded file is matched only
  // to the Unicode range for its writing system. This lets mixed-script
  // content switch fonts character-by-character, regardless of page locale.
  const latinUnicodeRange = 'U+0000-024F,U+1E00-1EFF,U+2000-206F,U+20A0-20CF,U+2100-214F,U+2C60-2C7F,U+A720-A7FF,U+AB30-AB6F,U+FB00-FB06'
  const persianUnicodeRange = 'U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200D'
  const faces: string[] = []

  if (settings.en?.font_url && /^https?:\/\//i.test(settings.en.font_url)) {
    faces.push(`@font-face{font-family:"GlacierScriptAware";src:url(${JSON.stringify(settings.en.font_url)}) format("${formatForCss[settings.en.file_format]}");unicode-range:${latinUnicodeRange};font-style:normal;font-weight:100 900;font-display:swap;}`)
  }
  if (settings.fa?.font_url && /^https?:\/\//i.test(settings.fa.font_url)) {
    faces.push(`@font-face{font-family:"GlacierScriptAware";src:url(${JSON.stringify(settings.fa.font_url)}) format("${formatForCss[settings.fa.file_format]}");unicode-range:${persianUnicodeRange};font-style:normal;font-weight:100 900;font-display:swap;}`)
  }

  let style = document.getElementById('glacier-language-font-faces') as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = 'glacier-language-font-faces'
    document.head.appendChild(style)
  }
  style.textContent = faces.join('\n')
}

export const defaultBranding: SiteBranding = {
  name: 'Glacier',
  nameFa: '',
  icon: 'diamond',
  tagline: 'Movies · Series · Discovery',
}

export const brandIconGlyphs: Record<BrandIcon, string> = {
  diamond: '◇',
  snowflake: '❄',
  sparkle: '✳',
  star: '✦',
}

function applyBrandIconToFavicon(icon: BrandIcon) {
  if (typeof document === 'undefined') return

  const gradient = `
    <defs>
      <linearGradient id="glacier-favicon-gradient" x1="7" y1="8" x2="57" y2="56" gradientUnits="userSpaceOnUse">
        <stop stop-color="#A98BFF"/>
        <stop offset=".52" stop-color="#9B8CFF"/>
        <stop offset="1" stop-color="#6EAFFF"/>
      </linearGradient>
    </defs>`

  const marks: Record<BrandIcon, string> = {
    diamond: `
      <path d="M32 5.5 58.5 32 32 58.5 5.5 32 32 5.5Z"
        fill="none" stroke="url(#glacier-favicon-gradient)" stroke-width="4" stroke-linejoin="round"/>`,
    snowflake: `
      <g fill="none" stroke="url(#glacier-favicon-gradient)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round">
        <path d="M32 6V32 M32 16 25 9 M32 16 39 9 M32 23 27 18 M32 23 37 18"/>
        <path d="M32 6V32 M32 16 25 9 M32 16 39 9 M32 23 27 18 M32 23 37 18" transform="rotate(60 32 32)"/>
        <path d="M32 6V32 M32 16 25 9 M32 16 39 9 M32 23 27 18 M32 23 37 18" transform="rotate(120 32 32)"/>
        <path d="M32 6V32 M32 16 25 9 M32 16 39 9 M32 23 27 18 M32 23 37 18" transform="rotate(180 32 32)"/>
        <path d="M32 6V32 M32 16 25 9 M32 16 39 9 M32 23 27 18 M32 23 37 18" transform="rotate(240 32 32)"/>
        <path d="M32 6V32 M32 16 25 9 M32 16 39 9 M32 23 27 18 M32 23 37 18" transform="rotate(300 32 32)"/>
      </g>`,
    sparkle: `
      <path d="M32 6V58 M6 32H58 M13.6 13.6 50.4 50.4 M50.4 13.6 13.6 50.4"
        fill="none" stroke="url(#glacier-favicon-gradient)" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>`,
    star: `
      <path d="M32 5 C36.8 20.8 43.2 27.2 59 32 C43.2 36.8 36.8 43.2 32 59 C27.2 43.2 20.8 36.8 5 32 C20.8 27.2 27.2 20.8 32 5Z"
        fill="url(#glacier-favicon-gradient)" stroke="none"/>`,
  }

  let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">${gradient}${marks[icon]}</svg>`
  link.type = 'image/svg+xml'
  link.sizes = 'any'
  link.href = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  link.dataset.glacierBrandIcon = icon
}

const readySectionCopies = new Set<string>()
let brandingPromise: Promise<SiteBranding> | null = null

function markSectionCopyReady(key: string) {
  readySectionCopies.add(key)
  window.dispatchEvent(new CustomEvent('glacier:section-copy-ready', { detail: key }))
}

export function useSectionCopyReady(key: string) {
  const [ready, setReady] = useState(readySectionCopies.has(key))
  useEffect(() => {
    const onReady = (event: Event) => {
      if ((event as CustomEvent<string>).detail === key) setReady(true)
    }
    window.addEventListener('glacier:section-copy-ready', onReady)
    if (readySectionCopies.has(key)) setReady(true)
    return () => window.removeEventListener('glacier:section-copy-ready', onReady)
  }, [key])
  return ready
}

export const defaultCopy: Record<string, SiteCopy> = {
  homeHero: {
    title: 'Find a story worth staying for.',
    description: 'Discover remarkable movies and series, find your next favourite, and keep the stories you love close.',
    buttonText: 'Explore categories',
    supportingText: 'A little less scrolling. A lot more discovering.',
  },
  recommendations: {
    title: 'Recommended movies & series',
    description: 'A starting collection of memorable stories. Explore by format or search for a title or genre.',
    eyebrow: 'Explore · selected by Glacier',
    buttonText: 'Browse all categories',
  },
  myMovies: {
    title: 'My movies',
    description: 'Keep the stories you love close. Your favourites and recently viewed titles will live here when you create an account.',
    eyebrow: 'Your personal space',
    supportingText: 'Your latest watches and the titles you most recently saved.',
    extras: {
      accountBadge: 'account',
      panelTitle: 'Your watchlist, all in one place.',
      panelDescription: 'Save films for later and pick up where your discovery journey left off.',
      favoriteTitle: 'Favourite movies & series',
      favoriteDescription: 'Build a personal collection of stories you want to remember.',
      recentTitle: 'Recently viewed',
      recentDescription: 'Find the titles you explored recently without searching again.',
      visitorButtonText: 'Sign in / Create account ↗',
      footnote: 'You can still explore recommendations without an account.',
      recentEyebrow: 'Pick up where you left off',
      favoritesEyebrow: 'Freshly saved',
      recentHeading: 'Recently watched',
      favoritesHeading: 'Recently added to favorites',
      favoritesLinkText: 'View all ↗',
      emptyRecentMessage: 'Your recently watched titles will appear here as you visit title pages.',
      emptyFavoritesMessage: 'Your favorite titles will appear here when you save them from the catalogue.',
    },
  },
  dnaTasteInvitation: {
    title: 'DNA Taste',
    description: 'Find your movie taste with DNA Taste.',
    buttonText: 'Explore your DNA taste',
  },
  about: {
    title: 'Great stories deserve to be found, remembered, and shared.',
    description: 'Glacier is a calm, considered home for movie and series discovery — focused on the stories, not the noise.',
    eyebrow: 'A little about Glacier',
    supportingText: 'Some stories find us at just the right moment.',
    extras: {
      cardsEyebrow: 'The Glacier feeling',
      cardsCaption: 'A few things we believe in',
      closingLine: 'Stay curious. The next story is waiting.',
    },
  },
  aboutCard1: {
    title: 'Every story starts somewhere',
    description: 'A feeling, a question, a world you haven’t visited yet.',
    extras: {
      detail: 'Sometimes you know exactly what you want to watch. Sometimes you just need a little spark. Glacier gives you room to follow either instinct.',
      number: '01',
      symbol: '✳',
      accent: '#78d8ce',
    },
  },
  aboutCard2: {
    title: 'There’s always more to discover',
    description: 'Find films and series that stay with you.',
    extras: {
      detail: 'Explore beyond the familiar, move between genres, and let one discovery lead to another. Your next favourite might be one you never expected.',
      number: '02',
      symbol: '✦',
      accent: '#f18f80',
    },
  },
  aboutCard3: {
    title: 'Keep the stories that matter',
    description: 'Build a collection that feels like your own.',
    extras: {
      detail: 'When a title catches your attention, save it. Your personal favorites shelf keeps the stories you want to return to close at hand.',
      number: '03',
      symbol: '♡',
      accent: '#f1bf79',
    },
  },
  categories: {
    title: 'Explore the collection',
    description: 'Browse and search the Glacier catalogue and find your next favourite.',
    eyebrow: 'Glacier catalogue · made for curious minds',
  },
  account: {
    title: 'A home for your discoveries',
    description: 'Create an account to get a more personal Glacier experience. You can explore the catalogue without signing in.',
  },
}

export const defaultSeo: Record<string, PageSeo> = {
  home: { title: 'Glacier — Movies, Series & Discovery', description: 'Discover remarkable movies and series with Glacier.' },
  categories: { title: 'Movies & Series — Glacier', description: 'Browse and search the Glacier collection.' },
  'ai-discovery': { title: 'AI Discovery — Glacier', description: 'Search movies and series by scenes, characters, plot details, and meaning. Discover recommendations based on your taste.' },
  login: { title: 'Sign in — Glacier', description: 'Sign in to your Glacier account.' },
  register: { title: 'Create an account — Glacier', description: 'Create your Glacier account.' },
  admin: { title: 'Admin — Glacier', description: 'Manage the Glacier website.' },
  'privacy-policy': { title: 'Privacy Policy — Glacier', description: 'Learn what information Glacier handles and how account and website data is used.' },
  'terms-of-service': { title: 'Terms of Service — Glacier', description: 'Read the rules for using Glacier’s movie and series discovery website.' },
  about: { title: 'About Glacier — Movies, Series & Discovery', description: 'Learn about Glacier’s movie and series catalogue, personal collections, and discovery tools.' },
}

function readObject<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...JSON.parse(raw) } as T : fallback
  } catch {
    return fallback
  }
}

export function readAllCopy(): Record<string, SiteCopy> {
  const saved = readObject<Record<string, SiteCopy>>('glacier-site-copy', defaultCopy)
  const merged: Record<string, SiteCopy> = { ...defaultCopy, ...saved }
  for (const [key, fallback] of Object.entries(defaultCopy)) {
    const current = saved[key] ?? fallback
    merged[key] = { ...fallback, ...current, extras: { ...(fallback.extras ?? {}), ...(current.extras ?? {}) } }
  }
  return merged
}
export function readAllSeo() { return readObject('glacier-page-seo', defaultSeo) }
export function readSectionCopy(key: string) {
  return readAllCopy()[key] ?? defaultCopy[key] ?? { title: '', description: '' }
}
export function saveAllCopy(copy: Record<string, SiteCopy>) {
  localStorage.setItem('glacier-site-copy', JSON.stringify(copy))
  window.dispatchEvent(new Event('glacier:site-copy-updated'))
}
export function saveAllSeo(seo: Record<string, PageSeo>) {
  localStorage.setItem('glacier-page-seo', JSON.stringify(seo))
  window.dispatchEvent(new Event('glacier:seo-updated'))
}
export function getPalette(): Palette {
  const value = localStorage.getItem('glacier-palette')
  return value === 'aurora' || value === 'ember' ? value : 'glacier'
}
export function applyPalette(palette: Palette) {
  localStorage.setItem('glacier-palette', palette)
  document.documentElement.dataset.palette = palette
  window.dispatchEvent(new Event('glacier:palette-updated'))
}

function normalizeBranding(value: Partial<SiteBranding> | null | undefined): SiteBranding {
  const icon = value?.icon
  return {
    name: typeof value?.name === 'string' && value.name.trim() ? value.name.trim() : defaultBranding.name,
    nameFa: typeof value?.nameFa === 'string' ? value.nameFa.trim() : '',
    icon: icon === 'snowflake' || icon === 'sparkle' || icon === 'star' ? icon : 'diamond',
    tagline: typeof value?.tagline === 'string' ? value.tagline : defaultBranding.tagline,
  }
}
export function getSiteBranding(): SiteBranding {
  try {
    return normalizeBranding({
      name: localStorage.getItem('glacier-site-name') ?? defaultBranding.name,
      nameFa: localStorage.getItem('glacier-site-name-fa') ?? '',
      icon: (localStorage.getItem('glacier-brand-icon') ?? defaultBranding.icon) as BrandIcon,
      tagline: localStorage.getItem('glacier-brand-tagline') ?? defaultBranding.tagline,
    })
  } catch {
    return defaultBranding
  }
}
export function applySiteBranding(value: SiteBranding) {
  const next = normalizeBranding(value)
  localStorage.setItem('glacier-site-name', next.name)
  localStorage.setItem('glacier-site-name-fa', next.nameFa)
  localStorage.setItem('glacier-brand-icon', next.icon)
  localStorage.setItem('glacier-brand-tagline', next.tagline)
  applyBrandIconToFavicon(next.icon)
  brandingPromise = Promise.resolve(next)
  window.dispatchEvent(new Event('glacier:branding-updated'))
}
async function loadSiteBranding(): Promise<SiteBranding> {
  if (brandingPromise) return brandingPromise
  brandingPromise = (async () => {
    const fallback = getSiteBranding()
    applyBrandIconToFavicon(fallback.icon)
    if (!isSupabaseConfigured || !supabase) return fallback
    try {
      const { data, error } = await supabase.from('site_settings').select('site_name,site_name_fa,brand_icon,brand_tagline').eq('id', true).maybeSingle()
      if (error || !data) return fallback
      const next = normalizeBranding({ name: data.site_name, nameFa: data.site_name_fa, icon: data.brand_icon as BrandIcon, tagline: data.brand_tagline })
      applyBrandIconToFavicon(next.icon)
      try {
        localStorage.setItem('glacier-site-name', next.name)
        localStorage.setItem('glacier-site-name-fa', next.nameFa)
        localStorage.setItem('glacier-brand-icon', next.icon)
        localStorage.setItem('glacier-brand-tagline', next.tagline)
      } catch {
        // Keep the in-memory value when browser storage is unavailable.
      }
      return next
    } catch {
      return fallback
    }
  })()
  return brandingPromise
}
export function useSiteBranding() {
  const [branding, setBranding] = useState<SiteBranding>(() => getSiteBranding())
  useEffect(() => {
    let active = true
    const refresh = () => {
      const next = getSiteBranding()
      applyBrandIconToFavicon(next.icon)
      setBranding(next)
    }
    window.addEventListener('glacier:branding-updated', refresh)
    window.addEventListener('storage', refresh)
    void loadSiteBranding().then((next) => {
      if (!active) return
      applyBrandIconToFavicon(next.icon)
      setBranding(next)
    })
    return () => {
      active = false
      window.removeEventListener('glacier:branding-updated', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  // Expose the correct name through the shared hook so every header, hero,
  // account and footer consumer uses the active language consistently.
  return { ...branding, name: getLocalizedBrandName(branding) }
}
export function getBrandIconGlyph(icon: BrandIcon) { return brandIconGlyphs[icon] ?? brandIconGlyphs.diamond }
export function getLocalizedBrandName(value: SiteBranding) { return getCurrentLocale() === 'fa' && value.nameFa.trim() ? value.nameFa.trim() : value.name }
export function replaceBrandName(value: string, siteName: string) {
  return value.replace(/\bGlacier\b/g, siteName)
}

type StoredSectionRow = {
  section_key: string
  title?: string | null
  description?: string | null
  eyebrow?: string | null
  button_text?: string | null
  supporting_text?: string | null
  extra_copy?: Record<string, unknown> | null
}

// All visible sections share one base-content request and, on Persian pages,
// one translation request. This prevents every hook from opening its own
// Supabase round trip while preserving the existing per-section fallbacks.
let siteSectionsRequest: Promise<Map<string, StoredSectionRow>> | null = null
let persianSectionTranslationsRequest: Promise<Map<string, StoredSectionRow>> | null = null

function invalidateSectionCopyRequests() {
  siteSectionsRequest = null
  persianSectionTranslationsRequest = null
}

if (typeof window !== 'undefined') {
  window.addEventListener('glacier:site-copy-updated', invalidateSectionCopyRequests)
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key === 'glacier-site-copy' || event.key === null) {
      invalidateSectionCopyRequests()
    }
  })
}

function loadSiteSections() {
  if (!supabase) return Promise.resolve(new Map<string, StoredSectionRow>())
  if (!siteSectionsRequest) {
    siteSectionsRequest = (async () => {
      const { data, error } = await supabase
        .from('site_sections')
        .select('section_key,title,description,eyebrow,button_text,supporting_text,extra_copy')
      if (error) throw error
      return new Map((data ?? []).map((row) => [row.section_key, row as StoredSectionRow]))
    })().catch((error: unknown) => {
      siteSectionsRequest = null
      throw error
    })
  }
  return siteSectionsRequest
}

function loadPersianSectionTranslations() {
  if (!supabase) return Promise.resolve(new Map<string, StoredSectionRow>())
  if (!persianSectionTranslationsRequest) {
    persianSectionTranslationsRequest = (async () => {
      const { data, error } = await supabase
        .from('site_section_translations')
        .select('section_key,title,description,eyebrow,button_text,supporting_text,extra_copy')
        .eq('language_code', 'fa')
      if (error) throw error
      return new Map((data ?? []).map((row) => [row.section_key, row as StoredSectionRow]))
    })().catch((error: unknown) => {
      // Keep the failure shared across mounted hooks; the next content update
      // or page visit can retry without starting a request for every section.
      console.info('Persian section copy is not available yet:', error instanceof Error ? error.message : error)
      return new Map<string, StoredSectionRow>()
    })
  }
  return persianSectionTranslationsRequest
}

export function useSectionCopy(key: string) {
  const branding = useSiteBranding()
  const [copy, setCopy] = useState<SiteCopy>(() => readSectionCopy(key))
  useEffect(() => {
    let active = true
    const load = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (active) { setCopy(readSectionCopy(key)); markSectionCopyReady(key) }
        return
      }
      try {
        const fallback = defaultCopy[key] ?? { title: '', description: '' }
        let nextCopy = readSectionCopy(key)
        const data = (await loadSiteSections()).get(key)
        if (data) {
          const savedExtras = Object.fromEntries(
            Object.entries((data.extra_copy ?? {}) as Record<string, string>)
              .filter(([, value]) => typeof value !== 'string' || value.trim().length > 0)
          )
          nextCopy = {
            ...fallback,
            ...nextCopy,
            title: data.title?.trim() ? data.title : fallback.title,
            description: data.description?.trim() ? data.description : fallback.description,
            eyebrow: data.eyebrow?.trim() ? data.eyebrow : fallback.eyebrow || '',
            buttonText: data.button_text?.trim() ? data.button_text : fallback.buttonText || '',
            supportingText: data.supporting_text?.trim() ? data.supporting_text : fallback.supportingText || '',
            extras: { ...(fallback.extras ?? {}), ...savedExtras },
          }
        }

        if (getCurrentLocale() === 'fa') {
          const translation = (await loadPersianSectionTranslations()).get(key)
          if (translation) {
            nextCopy = {
              ...nextCopy,
              title: translation.title?.trim() ? translation.title : nextCopy.title,
              description: translation.description?.trim() ? translation.description : nextCopy.description,
              eyebrow: translation.eyebrow?.trim() ? translation.eyebrow : nextCopy.eyebrow,
              buttonText: translation.button_text?.trim() ? translation.button_text : nextCopy.buttonText,
              supportingText: translation.supporting_text?.trim() ? translation.supporting_text : nextCopy.supportingText,
              extras: {
                ...(nextCopy.extras ?? {}),
                ...Object.fromEntries(
                  Object.entries((translation.extra_copy ?? {}) as Record<string, string>)
                    .filter(([, value]) => typeof value !== 'string' || value.trim().length > 0)
                ),
              },
            }
          }
        }

        if (active) setCopy(nextCopy)
      } catch (error) {
        console.error('Glacier section copy could not be loaded:', error)
      } finally {
        if (active) markSectionCopyReady(key)
      }
    }
    void load()
    const refresh = () => { void load() }
    const refreshFromStorage = (event: StorageEvent) => {
      if (event.key !== 'glacier-site-copy' && event.key !== null) return
      refresh()
    }
    window.addEventListener('glacier:site-copy-updated', refresh)
    window.addEventListener('storage', refreshFromStorage)
    return () => {
      active = false
      window.removeEventListener('glacier:site-copy-updated', refresh)
      window.removeEventListener('storage', refreshFromStorage)
    }
  }, [key])
  const localizedBrandName = getLocalizedBrandName(branding)
  const replace = (value?: string) => value === undefined ? undefined : replaceBrandName(translate(value), localizedBrandName)
  return {
    ...copy,
    title: replace(copy.title) ?? copy.title,
    description: replace(copy.description) ?? copy.description,
    eyebrow: replace(copy.eyebrow),
    buttonText: replace(copy.buttonText),
    supportingText: replace(copy.supportingText),
    extras: Object.fromEntries(Object.entries(copy.extras ?? {}).map(([extraKey, value]) => [extraKey, replaceBrandName(translate(value), localizedBrandName)])),
  }
}
