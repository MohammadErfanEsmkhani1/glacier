import { useEffect, useState, useSyncExternalStore } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'
import { getCurrentLocale, localizePath, normalizeSearchText } from './i18n'
import { fetchAllPages } from './paginatedQuery'

export type CatalogKind = 'movie' | 'series'
export type CatalogTitle = {
  id: string
  slug?: string
  title: string
  persianTitle?: string
  persianGenre?: string
  persianDisplayMode?: 'persian_only' | 'original_and_persian'
  persianShortDescription?: string
  persianFullDescription?: string
  kind: CatalogKind
  year: number
  genre: string
  short_description: string
  full_description: string
  actors: string
  director: string
  poster_url: string | null
  banner_url?: string | null
  featured: boolean
  persianOriginal?: boolean
  createdAt?: string
}

export const starterTitles: CatalogTitle[] = []

const CATALOG_STORAGE_KEY = 'glacier-catalogue'

function readLocalCatalog(): CatalogTitle[] {
  try {
    const saved = localStorage.getItem(CATALOG_STORAGE_KEY)
    const parsed: unknown = saved ? JSON.parse(saved) : []
    return Array.isArray(parsed) ? parsed.map((entry) => {
      const item = entry as Partial<CatalogTitle> & { description?: string }
      return {
        ...item,
        short_description: item.short_description ?? item.description ?? '',
        full_description: item.full_description ?? '',
        actors: item.actors ?? '',
        director: item.director ?? '',
        banner_url: item.banner_url ?? null,
      } as CatalogTitle
    }) : []
  } catch {
    return []
  }
}

let cachedTitles: CatalogTitle[] = readLocalCatalog()
let catalogHasLoaded = false
let catalogRequest: Promise<void> | null = null
const catalogListeners = new Set<() => void>()

function notifyCatalogChange() {
  catalogListeners.forEach((listener) => listener())
}

function persistLocalCatalog(titles: CatalogTitle[]) {
  try {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(titles))
  } catch {
    // The in-memory catalogue still works when browser storage is unavailable or full.
  }
}

function markCatalogLoaded() {
  catalogHasLoaded = true
  window.dispatchEvent(new Event('glacier:catalogue-ready'))
}

function subscribeCatalog(listener: () => void) {
  catalogListeners.add(listener)
  return () => catalogListeners.delete(listener)
}

function getCatalogSnapshot() {
  return cachedTitles
}

async function loadCatalog(force = false) {
  if (!force && catalogHasLoaded) return
  if (catalogRequest) return catalogRequest

  const client = supabase
  if (!isSupabaseConfigured || !client) {
    cachedTitles = readLocalCatalog()
    catalogHasLoaded = true
    notifyCatalogChange()
    markCatalogLoaded()
    return
  }

  catalogRequest = (async () => {
    try {
      const catalogRows = await fetchAllPages((from, to) => client
        .from('titles')
        .select('id,slug,title,kind,release_year,genre,short_description,full_description,actors,director,poster_url,banner_url,featured,persian_original,created_at')
        .order('sort_order', { ascending: true })
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to))

      let translationsByTitle = new Map<string, { display_title: string; display_mode: 'persian_only' | 'original_and_persian'; short_description: string; full_description: string }>()
      let persianGenresByTitle = new Map<string, string>()
      if (getCurrentLocale() === 'fa') {
        // Fetch title translations and their optional custom genres together.
        // On databases that have not applied the genre migration yet, retry
        // with the original translation columns so Persian titles still work.
        let translationRows: Array<{
          title_id: string
          display_title: string
          display_mode: 'persian_only' | 'original_and_persian'
          short_description: string
          full_description: string
          persian_genre?: string | null
        }> = []
        try {
          translationRows = await fetchAllPages((from, to) => client
            .from('title_translations')
            .select('title_id,display_title,display_mode,short_description,full_description,persian_genre')
            .eq('language_code', 'fa')
            .order('title_id', { ascending: true })
            .range(from, to))
        } catch (error) {
          console.info('Combined Persian title translations are not available yet; retrying the base translation fields:', error instanceof Error ? error.message : error)
          try {
            translationRows = await fetchAllPages((from, to) => client
              .from('title_translations')
              .select('title_id,display_title,display_mode,short_description,full_description')
              .eq('language_code', 'fa')
              .order('title_id', { ascending: true })
              .range(from, to))
          } catch (fallbackError) {
            console.info('Persian title translations are not available yet:', fallbackError instanceof Error ? fallbackError.message : fallbackError)
          }
        }
        translationsByTitle = new Map(translationRows.map((row) => [row.title_id, row] as const))
        persianGenresByTitle = new Map(translationRows.map((row) => [row.title_id, row.persian_genre ?? ''] as const))
      }

      cachedTitles = catalogRows.map((item) => {
        const translation = translationsByTitle.get(item.id)
        return {
        id: item.id,
        slug: item.slug,
        title: item.title,
        persianTitle: translation?.display_title ?? undefined,
        persianGenre: persianGenresByTitle.get(item.id) ?? undefined,
        persianDisplayMode: translation?.display_mode ?? 'persian_only',
        persianShortDescription: translation?.short_description ?? undefined,
        persianFullDescription: translation?.full_description ?? undefined,
        kind: item.kind,
        year: item.release_year ?? 0,
        genre: item.genre,
        short_description: item.short_description ?? '',
        full_description: item.full_description ?? '',
        actors: item.actors ?? '',
        director: item.director ?? '',
        poster_url: item.poster_url,
        banner_url: item.banner_url ?? null,
        featured: item.featured,
        persianOriginal: item.persian_original === true,
        createdAt: item.created_at,
      }
      })
      // Persist successful catalogue responses so the next page load can render
      // from local storage immediately while this query refreshes in background.
      persistLocalCatalog(cachedTitles)
      catalogHasLoaded = true
      notifyCatalogChange()
      markCatalogLoaded()
    } catch (error) {
      console.error('Glacier catalogue request failed:', error)
      // Fall back to the previously cached/local catalogue if the network is unavailable.
      if (!catalogHasLoaded) {
        cachedTitles = readLocalCatalog()
        catalogHasLoaded = true
      }
      notifyCatalogChange()
      markCatalogLoaded()
    }
  })().finally(() => {
    catalogRequest = null
  })

  return catalogRequest
}

export function useCatalogReady() {
  const [ready, setReady] = useState(catalogHasLoaded || cachedTitles.length > 0)

  useEffect(() => {
    const onReady = () => setReady(true)
    window.addEventListener('glacier:catalogue-ready', onReady)
    if (catalogHasLoaded || cachedTitles.length > 0) setReady(true)
    return () => window.removeEventListener('glacier:catalogue-ready', onReady)
  }, [])

  return ready
}

export function slugifyTitle(title: string) {
  const slug = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'title'
}

export function getTitleUrl(item: Pick<CatalogTitle, 'title' | 'slug'>) {
  return localizePath('/title/' + (item.slug || slugifyTitle(item.title)), getCurrentLocale())
}

export { normalizeSearchText }

export function readCatalog(): CatalogTitle[] {
  return cachedTitles
}

export async function refreshCatalog(): Promise<CatalogTitle[]> {
  await loadCatalog(true)
  return cachedTitles
}

/**
 * Warm the shared catalogue with a title fetched on its detail page.
 * This is intentionally local and synchronous: Home can render the title
 * immediately without waiting for a second Data API request.
 */
export function cacheCatalogTitle(title: CatalogTitle) {
  const existingIndex = cachedTitles.findIndex((item) => item.id === title.id)
  if (existingIndex >= 0) {
    const next = [...cachedTitles]
    next[existingIndex] = {
      ...next[existingIndex],
      ...title,
      createdAt: title.createdAt ?? next[existingIndex].createdAt,
    }
    cachedTitles = next
  } else {
    cachedTitles = [...cachedTitles, title]
  }

  persistLocalCatalog(cachedTitles)
  notifyCatalogChange()
}

export function saveCatalog(titles: CatalogTitle[]) {
  persistLocalCatalog(titles)
  cachedTitles = titles
  catalogHasLoaded = true
  notifyCatalogChange()
  window.dispatchEvent(new Event('glacier:catalogue-updated'))
}

function refreshCatalogFromLocalStorage() {
  const next = readLocalCatalog()
  cachedTitles = next
  notifyCatalogChange()
}

export function useCatalog() {
  const titles = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogSnapshot)

  useEffect(() => {
    const refreshFromServer = () => { void loadCatalog(true) }
    const handleStorage = (event: StorageEvent) => {
      // Only catalogue-cache changes should affect this store. Auth/session and
      // unrelated application storage changes must not trigger catalogue queries.
      if (event.key !== CATALOG_STORAGE_KEY && event.key !== null) return
      refreshCatalogFromLocalStorage()
    }
    const handlePageShow = () => {
      // A page restored with browser Back can hold an older in-memory snapshot
      // even though the title page has since warmed localStorage.
      refreshCatalogFromLocalStorage()
    }

    void loadCatalog()
    window.addEventListener('glacier:catalogue-updated', refreshFromServer)
    window.addEventListener('storage', handleStorage)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener('popstate', handlePageShow)
    return () => {
      window.removeEventListener('glacier:catalogue-updated', refreshFromServer)
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('pageshow', handlePageShow)
      window.removeEventListener('popstate', handlePageShow)
    }
  }, [])

  return titles
}
