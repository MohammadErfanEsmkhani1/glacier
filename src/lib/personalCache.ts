const CACHE_VERSION = 'v1'

export type PendingPersonalChange = {
  titleId: string
  present: boolean
  updatedAt: number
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
  } catch {
    // Storage can be unavailable or full; in-memory state still works.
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
