import { useEffect, useState, useSyncExternalStore } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'

export type CatalogKind = 'movie' | 'series'
export type CatalogTitle = {
  id: string
  slug?: string
  title: string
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
  createdAt?: string
}

export const starterTitles: CatalogTitle[] = []

function readLocalCatalog(): CatalogTitle[] {
  try {
    const saved = localStorage.getItem('glacier-catalogue')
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
    localStorage.setItem('glacier-catalogue', JSON.stringify(titles))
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

  if (!isSupabaseConfigured || !supabase) {
    cachedTitles = readLocalCatalog()
    catalogHasLoaded = true
    notifyCatalogChange()
    markCatalogLoaded()
    return
  }

  catalogRequest = (async () => {
    try {
      const { data, error } = await supabase
        .from('titles')
        .select('id,slug,title,kind,release_year,genre,short_description,full_description,actors,director,poster_url,banner_url,featured,created_at')
        .order('sort_order', { ascending: true })
        .order('title', { ascending: true })

      if (error) {
        console.error('Glacier catalogue could not be loaded:', error.message)
        // Keep previously cached data visible if a background refresh fails.
        catalogHasLoaded = true
        notifyCatalogChange()
        markCatalogLoaded()
        return
      }

      cachedTitles = (data ?? []).map((item) => ({
        id: item.id,
        slug: item.slug,
        title: item.title,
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
        createdAt: item.created_at,
      }))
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
  return '/title/' + (item.slug || slugifyTitle(item.title))
}

export function readCatalog(): CatalogTitle[] {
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

export function useCatalog() {
  const titles = useSyncExternalStore(subscribeCatalog, getCatalogSnapshot, getCatalogSnapshot)

  useEffect(() => {
    const refresh = () => { void loadCatalog(true) }
    void loadCatalog()
    window.addEventListener('glacier:catalogue-updated', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('glacier:catalogue-updated', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  return titles
}
