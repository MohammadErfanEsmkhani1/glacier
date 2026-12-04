import type { CatalogTitle } from './catalog'

const CACHE_VERSION = 'v1'

export type PendingPersonalChange = {
  titleId: string
  present: boolean
  updatedAt: number
}

const PERSONAL_TITLE_CACHE_VERSION = 'v1'
const AUTH_PENDING_RECENT_KEY = 'glacier:recent:auth-pending:v1'
const authPendingRecentMemory = new Map<string, CatalogTitle>()

function personalTitleCacheKey(userId: string) {
  return `glacier:recent-titles:${PERSONAL_TITLE_CACHE_VERSION}:${userId}`
}

function isCatalogTitle(value: unknown): value is CatalogTitle {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string'
    && typeof item.title === 'string'
    && (item.kind === 'movie' || item.kind === 'series')
    && typeof item.year === 'number'
    && typeof item.genre === 'string'
    && typeof item.short_description === 'string'
    && typeof item.full_description === 'string'
    && typeof item.actors === 'string'
    && typeof item.director === 'string'
    && (typeof item.poster_url === 'string' || item.poster_url === null)
    && typeof item.featured === 'boolean'
  )
}

/**
 * Keep a title opened while Supabase is still resolving the persisted session.
 * This temporary queue is cleared as soon as auth resolves, so it is never
 * carried from a signed-out browser into a later account session.
 */
export function readAuthPendingRecentTitles(): CatalogTitle[] {
  let stored: CatalogTitle[] = []
  try {
    const raw = localStorage.getItem(AUTH_PENDING_RECENT_KEY)
    const value: unknown = raw ? JSON.parse(raw) : []
    stored = Array.isArray(value) ? value.filter(isCatalogTitle) : []
  } catch {
    stored = []
  }

  const merged = new Map<string, CatalogTitle>()
  const candidates = [...Array.from(authPendingRecentMemory.values()).reverse(), ...stored]
  for (const title of candidates) {
    if (!merged.has(title.id)) merged.set(title.id, title)
  }
  return [...merged.values()].slice(0, 50)
}

export function queueAuthPendingRecentTitle(title: CatalogTitle) {
  authPendingRecentMemory.delete(title.id)
  authPendingRecentMemory.set(title.id, title)
  const next = readAuthPendingRecentTitles()
  try {
    localStorage.setItem(AUTH_PENDING_RECENT_KEY, JSON.stringify(next))
  } catch (error) {
    console.warn('Could not persist the pending Glacier recent title locally:', error)
  }
  return next
}

export function clearAuthPendingRecentTitles() {
  authPendingRecentMemory.clear()
  try {
    localStorage.removeItem(AUTH_PENDING_RECENT_KEY)
  } catch (error) {
    console.warn('Could not clear the pending Glacier recent-title cache:', error)
  }
}

/** Read the title details needed to render this account's recent shelf offline. */
export function readRecentTitleDetails(userId: string): CatalogTitle[] {
  try {
    const raw = localStorage.getItem(personalTitleCacheKey(userId))
    const value: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(value) ? value.filter(isCatalogTitle).slice(0, 50) : []
  } catch {
    return []
  }
}

/** Cache a recently viewed title before its asynchronous database write begins. */
export function writeRecentTitleDetails(userId: string, title: CatalogTitle) {
  const titles = readRecentTitleDetails(userId)
  const next = [title, ...titles.filter((item) => item.id !== title.id)].slice(0, 50)
  try {
    localStorage.setItem(personalTitleCacheKey(userId), JSON.stringify(next))
  } catch (error) {
    console.warn('Could not persist Glacier recent-title details locally:', error)
  }
  return next
}

function cacheKey(kind: 'favorites' | 'recent', userId: string) {
  return `glacier:${kind}:${CACHE_VERSION}:${userId}`
}

function pendingKey(kind: 'favorites' | 'recent', userId: string) {
  return `glacier:${kind}:pending:${CACHE_VERSION}:${userId}`
}

export function readPersonalIds(kind: 'favorites' | 'recent', userId: string): string[] {
  try {
    const raw = localStorage.getItem(cacheKey(kind, userId))
    const value: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function writePersonalIds(kind: 'favorites' | 'recent', userId: string, ids: string[]) {
  try {
    localStorage.setItem(cacheKey(kind, userId), JSON.stringify(ids))
  } catch (error) {
    console.warn('Could not persist Glacier personal-list IDs locally:', error)
  }
}

export function readPendingPersonalChanges(
  kind: 'favorites' | 'recent',
  userId: string,
): PendingPersonalChange[] {
  try {
    const raw = localStorage.getItem(pendingKey(kind, userId))
    const value: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(value)) return []
    return value.filter((entry): entry is PendingPersonalChange =>
      Boolean(
        entry
        && typeof entry.titleId === 'string'
        && typeof entry.present === 'boolean'
        && typeof entry.updatedAt === 'number'
        && Number.isFinite(entry.updatedAt),
      ),
    )
  } catch {
    return []
  }
}

export function queuePendingPersonalChange(
  kind: 'favorites' | 'recent',
  userId: string,
  titleId: string,
  present: boolean,
  updatedAt = Date.now(),
) {
  const changes = readPendingPersonalChanges(kind, userId)
    .filter((change) => change.titleId !== titleId)
  changes.push({ titleId, present, updatedAt })
  try {
    localStorage.setItem(pendingKey(kind, userId), JSON.stringify(changes))
  } catch {
    // Storage can be unavailable or full; visible in-memory state still updates.
  }
  return updatedAt
}

export function clearPendingPersonalChange(
  kind: 'favorites' | 'recent',
  userId: string,
  titleId: string,
  updatedAt?: number,
) {
  const changes = readPendingPersonalChanges(kind, userId)
    .filter((change) => change.titleId !== titleId || (updatedAt !== undefined && change.updatedAt !== updatedAt))
  try {
    if (changes.length) localStorage.setItem(pendingKey(kind, userId), JSON.stringify(changes))
    else localStorage.removeItem(pendingKey(kind, userId))
  } catch {
    // Storage can be unavailable or full; the pending item can be retried later.
  }
}
