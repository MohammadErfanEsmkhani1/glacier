import { useEffect, useSyncExternalStore } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { CatalogTitle } from './catalog'
import { supabase } from './supabase'
import {
  clearPendingPersonalChange,
  clearAuthPendingRecentTitles,
  readAuthPendingRecentTitles,
  readRecentTitleDetails,
  writeRecentTitleDetails,
  queueAuthPendingRecentTitle,
  queuePendingPersonalChange,
  readPendingPersonalChanges,
  readPersonalIds,
  writePersonalIds,
} from './personalCache'

type ListKind = 'favorites' | 'recent'

type PersonalListsSnapshot = {
  userId: string | null
  favoriteIds: string[]
  recentIds: string[]
  recentTitles: CatalogTitle[]
  loadingFavorites: boolean
  loadingRecent: boolean
  refreshing: boolean
  error: string
}

type ListChange = {
  kind: ListKind
  userId: string
  titleId: string
  present: boolean
  updatedAt: number
}

const EMPTY_SNAPSHOT: PersonalListsSnapshot = {
  userId: null,
  favoriteIds: [],
  recentIds: [],
  recentTitles: [],
  loadingFavorites: true,
  loadingRecent: true,
  refreshing: false,
  error: '',
}

const listeners = new Set<() => void>()
const revisions: Record<ListKind, number> = { favorites: 0, recent: 0 }
const pendingWrites = new Map<string, Promise<void>>()
const rollbackSnapshots = new Map<string, string[]>()
const recentTitleMemory = new Map<string, CatalogTitle>()

let snapshot = EMPTY_SNAPSHOT
let started = false
let realtimeChannel: RealtimeChannel | null = null
let localChannel: BroadcastChannel | null = null
let lastResumeSync = 0
let authResolved = false

function recentTitleMemoryKey(userId: string, titleId: string) {
  return userId + ':' + titleId
}

function publishSnapshot(next: Partial<PersonalListsSnapshot>) {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getSnapshot() {
  return snapshot
}

function idsFor(kind: ListKind) {
  return kind === 'favorites' ? snapshot.favoriteIds : snapshot.recentIds
}

function cachedRecentTitles(ids: string[], userId: string) {
  const byId = new Map(readRecentTitleDetails(userId).map((title) => [title.id, title] as const))
  return ids
    .map((id) => recentTitleMemory.get(recentTitleMemoryKey(userId, id)) ?? byId.get(id))
    .filter((title): title is CatalogTitle => Boolean(title))
}

function setIds(kind: ListKind, ids: string[], userId?: string) {
  // A local optimistic change is sufficient to render the shelf. Do not keep
  // the UI behind a loading gate while the remote reconciliation is pending.
  if (kind === 'favorites') publishSnapshot({ favoriteIds: ids, loadingFavorites: false })
  else publishSnapshot({
    recentIds: ids,
    loadingRecent: false,
    ...(userId ? { recentTitles: cachedRecentTitles(ids, userId) } : {}),
  })
}

function applyChangeToIds(ids: string[], titleId: string, present: boolean) {
  if (!present) return ids.filter((id) => id !== titleId)
  return [titleId, ...ids.filter((id) => id !== titleId)]
}

function applyPendingChanges(kind: ListKind, ids: string[], userId: string) {
  return readPendingPersonalChanges(kind, userId)
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .reduce((current, change) => {
      const next = applyChangeToIds(current, change.titleId, change.present)
      return kind === 'recent' ? next.slice(0, 50) : next
    }, ids)
}

function cacheIds(kind: ListKind, userId: string, ids: string[]) {
  writePersonalIds(kind, userId, ids)
}

function applyChange(change: ListChange, broadcastToOtherTabs = false) {
  if (snapshot.userId !== change.userId) return

  // A local change that has not reached the database takes precedence over
  // an older event arriving from another tab or a delayed Realtime message.
  const pending = readPendingPersonalChanges(change.kind, change.userId)
    .find((entry) => entry.titleId === change.titleId)
  if (pending && pending.updatedAt > change.updatedAt) return

  const nextIds = applyChangeToIds(idsFor(change.kind), change.titleId, change.present)
  const next = change.kind === 'recent' ? nextIds.slice(0, 50) : nextIds
  revisions[change.kind] += 1
  cacheIds(change.kind, change.userId, next)
  setIds(change.kind, next, change.userId)

  if (broadcastToOtherTabs) {
    try {
      localChannel?.postMessage(change)
    } catch {
      // The current tab remains fully functional when BroadcastChannel is unavailable.
    }
  }
}

function createChangeVersion(kind: ListKind, userId: string, titleId: string) {
  const previous = readPendingPersonalChanges(kind, userId)
    .find((change) => change.titleId === titleId)
  return Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1)
}

function getMessageError(error: unknown) {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Your change is saved on this device and will be synchronized when possible.'
}

function hasDatabaseErrorCode(error: unknown) {
  return Boolean(error && typeof error === 'object' && 'code' in error && typeof error.code === 'string')
}

async function persistPendingChange(
  kind: ListKind,
  userId: string,
  titleId: string,
  updatedAt: number,
  rollbackIds?: string[],
) {
  if (!supabase || snapshot.userId !== userId || !navigator.onLine) return

  const pending = readPendingPersonalChanges(kind, userId)
    .find((change) => change.titleId === titleId && change.updatedAt === updatedAt)
  if (!pending) return

  try {
    const result = kind === 'favorites'
      ? pending.present
        ? await supabase.from('user_favorites').upsert(
            { user_id: userId, title_id: titleId },
            { onConflict: 'user_id,title_id', ignoreDuplicates: true },
          )
        : await supabase.from('user_favorites').delete().eq('user_id', userId).eq('title_id', titleId)
      : pending.present
        ? await supabase.from('user_recently_watched').upsert(
            {
              user_id: userId,
              title_id: titleId,
              watched_at: new Date(updatedAt).toISOString(),
            },
            { onConflict: 'user_id,title_id' },
          )
        : await supabase.from('user_recently_watched').delete().eq('user_id', userId).eq('title_id', titleId)

    if (result.error) {
      // Keep transient failures queued. A definite database rejection can be
      // rolled back, but only if no newer click superseded this operation.
      if (hasDatabaseErrorCode(result.error)) {
        const latest = readPendingPersonalChanges(kind, userId)
          .find((change) => change.titleId === titleId)
        if (latest?.updatedAt === updatedAt) {
          clearPendingPersonalChange(kind, userId, titleId, updatedAt)
          const key = kind + ':' + userId + ':' + titleId
          const rollback = rollbackSnapshots.get(key) ?? rollbackIds
          if (rollback && snapshot.userId === userId) {
            revisions[kind] += 1
            cacheIds(kind, userId, rollback)
            setIds(kind, rollback, userId)
          } else if (snapshot.userId === userId) {
            // A pending operation restored from a previous page load has no
            // in-memory rollback snapshot. Invalidate older reads and reconcile.
            revisions[kind] += 1
            void syncPersonalLists(userId)
          }
          rollbackSnapshots.delete(key)
        }
      }
      publishSnapshot({ error: getMessageError(result.error) })
      return
    }

    clearPendingPersonalChange(kind, userId, titleId, updatedAt)
    // Invalidate any read that began before this write committed.
    revisions[kind] += 1
    if (snapshot.userId === userId) publishSnapshot({ error: '' })
  } catch (error) {
    // Network failures stay optimistic and are retried on the next online or
    // foreground event instead of blocking navigation or the page render.
    publishSnapshot({ error: getMessageError(error) })
  }
}

function enqueuePendingWrite(
  kind: ListKind,
  userId: string,
  titleId: string,
  updatedAt: number,
  rollbackIds?: string[],
) {
  const key = kind + ':' + userId + ':' + titleId
  if (pendingWrites.has(key)) return

  if (rollbackIds && !rollbackSnapshots.has(key)) {
    rollbackSnapshots.set(key, rollbackIds)
  }

  const task = Promise.resolve().then(
    () => persistPendingChange(kind, userId, titleId, updatedAt, rollbackIds),
  )
  pendingWrites.set(key, task)

  void task.finally(() => {
    if (pendingWrites.get(key) !== task) return
    pendingWrites.delete(key)

    // If a newer click replaced this title while the older request was in
    // flight, send only the newest queued value after the first request ends.
    const latest = readPendingPersonalChanges(kind, userId)
      .find((change) => change.titleId === titleId)
    if (latest && latest.updatedAt !== updatedAt && navigator.onLine && snapshot.userId === userId) {
      enqueuePendingWrite(kind, userId, titleId, latest.updatedAt)
      return
    }

    if (!latest) rollbackSnapshots.delete(key)
  })
}

function replayPendingChanges(userId: string) {
  if (!supabase || snapshot.userId !== userId || !navigator.onLine) return
  for (const kind of ['favorites', 'recent'] as const) {
    for (const change of readPendingPersonalChanges(kind, userId)) {
      enqueuePendingWrite(kind, userId, change.titleId, change.updatedAt)
    }
  }
}

function syncPersonalLists(userId: string) {
  if (!supabase || snapshot.userId !== userId) return Promise.resolve()

  const favoritesRevision = revisions.favorites
  const recentRevision = revisions.recent

  const favoritesRequest = supabase.from('user_favorites')
    .select('title_id')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  const recentRequest = supabase.from('user_recently_watched')
    .select('title_id')
    .eq('user_id', userId)
    .order('watched_at', { ascending: false })
    .limit(50)

  return Promise.all([favoritesRequest, recentRequest]).then(([favorites, recent]) => {
    if (snapshot.userId !== userId) return

    if (!favorites.error && revisions.favorites === favoritesRevision) {
      const ids = applyPendingChanges(
        'favorites',
        (favorites.data ?? []).map((row) => row.title_id),
        userId,
      )
      cacheIds('favorites', userId, ids)
      publishSnapshot({ favoriteIds: ids })
    } else if (favorites.error) {
      publishSnapshot({ error: getMessageError(favorites.error) })
    }

    if (!recent.error && revisions.recent === recentRevision) {
      const ids = applyPendingChanges(
        'recent',
        (recent.data ?? []).map((row) => row.title_id),
        userId,
      )
      cacheIds('recent', userId, ids)
      publishSnapshot({ recentIds: ids, recentTitles: cachedRecentTitles(ids, userId) })
    } else if (recent.error) {
      console.error('Could not synchronize recently watched titles:', recent.error.message)
    }

    publishSnapshot({ loadingFavorites: false, loadingRecent: false })
  }).catch((error: unknown) => {
    if (snapshot.userId !== userId) return
    publishSnapshot({
      loadingFavorites: false,
      loadingRecent: false,
      error: getMessageError(error),
    })
  })
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function asString(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function handleRealtimeMessage(raw: unknown) {
  const outer = asRecord(raw)
  if (!outer) return

  const body = asRecord(outer.payload) ?? outer
  const table = asString(body.table) || asString(outer.table)
  const event = (
    asString(body.type)
    || asString(body.eventType)
    || asString(body.operation)
    || asString(outer.event)
    || asString(outer.type)
  ).toUpperCase()

  const record = asRecord(body.record)
    ?? asRecord(body.new_record)
    ?? asRecord(body.new)
    ?? asRecord(outer.record)
  const oldRecord = asRecord(body.old_record)
    ?? asRecord(body.old)
    ?? asRecord(outer.old_record)
  const row = event === 'DELETE' ? oldRecord : record

  if (!row || (table !== 'user_favorites' && table !== 'user_recently_watched')) return

  const userId = asString(row.user_id)
  const titleId = asString(row.title_id)
  if (!userId || !titleId || userId !== snapshot.userId) return

  const kind: ListKind = table === 'user_favorites' ? 'favorites' : 'recent'
  const updatedAtValue = kind === 'favorites'
    ? asString(row.created_at)
    : asString(row.watched_at)
  const parsedUpdatedAt = Date.parse(updatedAtValue)
  const change: ListChange = {
    kind,
    userId,
    titleId,
    present: event !== 'DELETE',
    updatedAt: Number.isFinite(parsedUpdatedAt) ? parsedUpdatedAt : Date.now(),
  }
  applyChange(change)
}

async function connectRealtime(
  userId: string,
  onFirstSubscribe: () => void,
  onReconnect: () => void,
) {
  if (!supabase) return
  const client = supabase

  try {
    const { data: { session } } = await client.auth.getSession()
    if (!session || session.user.id !== userId || snapshot.userId !== userId) return

    await client.realtime.setAuth(session.access_token)
    if (snapshot.userId !== userId) return

    const channel = client
      .channel('glacier:personal-lists:' + userId, { config: { private: true } })
      .on('broadcast', { event: '*' }, handleRealtimeMessage)

    realtimeChannel = channel
    let hasSubscribed = false

    channel.subscribe((status) => {
      if (snapshot.userId !== userId) return
      if (status !== 'SUBSCRIBED') return

      if (!hasSubscribed) {
        hasSubscribed = true
        onFirstSubscribe()
      } else {
        onReconnect()
      }
    })
  } catch (error) {
    console.error('Glacier personal-list live updates are unavailable:', error)
  }
}

function hydrateFromCache(userId: string) {
  if (snapshot.userId !== userId) return

  // Any server read started before this cache hydration may contain an older
  // snapshot. Invalidate those responses so they cannot overwrite the freshly
  // restored local state when they resolve after browser history navigation.
  revisions.favorites += 1
  revisions.recent += 1

  const favoriteIds = applyPendingChanges('favorites', readPersonalIds('favorites', userId), userId)
  const recentIds = applyPendingChanges('recent', readPersonalIds('recent', userId), userId)
  const recentTitles = cachedRecentTitles(recentIds, userId)
  const hasFavoriteCache = favoriteIds.length > 0
    || readPendingPersonalChanges('favorites', userId).length > 0
  const hasRecentCache = recentIds.length > 0
    || recentTitles.length > 0
    || readPendingPersonalChanges('recent', userId).length > 0

  publishSnapshot({
    favoriteIds,
    recentIds,
    recentTitles,
    // A restored page can retain stale loading flags from before it was frozen.
    // Once cached entries are available, do not keep the shelves behind a
    // loading gate while the Supabase refresh continues in the background.
    ...(hasFavoriteCache ? { loadingFavorites: false } : {}),
    ...(hasRecentCache ? { loadingRecent: false } : {}),
  })
}

function handleLocalBroadcast(raw: unknown) {
  const message = asRecord(raw)
  if (!message) return

  const kind = message.kind
  const userId = message.userId
  const titleId = message.titleId
  const present = message.present
  const updatedAt = message.updatedAt

  if (
    (kind !== 'favorites' && kind !== 'recent')
    || typeof userId !== 'string'
    || typeof titleId !== 'string'
    || typeof present !== 'boolean'
    || typeof updatedAt !== 'number'
  ) return

  applyChange({ kind, userId, titleId, present, updatedAt })
}

function startPersonalLists() {
  if (started) return
  started = true

  if (!supabase) {
    authResolved = true
    clearAuthPendingRecentTitles()
    publishSnapshot({ loadingFavorites: false, loadingRecent: false })
    return
  }
  // Capture the narrowed client once; callbacks execute after this function
  // returns, so TypeScript cannot safely narrow the imported nullable binding.
  const client = supabase

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      localChannel = new BroadcastChannel('glacier:personal-lists')
      localChannel.onmessage = (event: MessageEvent<unknown>) => handleLocalBroadcast(event.data)
    }
  } catch {
    localChannel = null
  }

  let resumeRequest: Promise<void> | null = null

  const handleResume = (force = false) => {
    if (!force && document.visibilityState !== 'visible') return
    // Prevent duplicate pageshow/focus/visibility events from invalidating an
    // in-flight server read by hydrating the same cache a second time.
    if (resumeRequest) return

    const currentUserId = snapshot.userId
    const now = Date.now()
    if (!force && currentUserId && now - lastResumeSync < 1500) {
      hydrateFromCache(currentUserId)
      replayPendingChanges(currentUserId)
      return
    }
    lastResumeSync = now

    if (currentUserId) {
      // Keep the existing shelf contents visible while both lists synchronize.
      publishSnapshot({ refreshing: true })
      hydrateFromCache(currentUserId)
      replayPendingChanges(currentUserId)
    }

    // Re-check the persisted session after history restoration.
    resumeRequest = client.auth.getSession()
      .then(async ({ data, error }) => {
        if (error) {
          if (currentUserId && snapshot.userId === currentUserId) {
            replayPendingChanges(currentUserId)
            await syncPersonalLists(currentUserId)
          }
          return
        }

        const resumedUserId = data.session?.user.id ?? null
        if (snapshot.userId !== resumedUserId) activateUser(resumedUserId)
        if (!resumedUserId || snapshot.userId !== resumedUserId) return

        hydrateFromCache(resumedUserId)
        replayPendingChanges(resumedUserId)
        await syncPersonalLists(resumedUserId)
      })
      .catch(async (error: unknown) => {
        const activeUserId = snapshot.userId
        if (activeUserId) {
          replayPendingChanges(activeUserId)
          await syncPersonalLists(activeUserId)
        }
        console.warn('Glacier could not refresh personal lists after returning to the page:', error)
      })
      .finally(() => {
        resumeRequest = null
        publishSnapshot({ refreshing: false })
      })
  }

  const handleOnline = () => {
    if (!snapshot.userId) return
    replayPendingChanges(snapshot.userId)
    void syncPersonalLists(snapshot.userId)
  }

  const handleStorage = (event: StorageEvent) => {
    const userId = snapshot.userId
    if (!userId || !event.key) return
    if (
      event.key === 'glacier:favorites:v1:' + userId
      || event.key === 'glacier:favorites:pending:v1:' + userId
      || event.key === 'glacier:recent:v1:' + userId
      || event.key === 'glacier:recent:pending:v1:' + userId
    ) hydrateFromCache(userId)
  }

  const handleVisibleResume = () => handleResume()

  // Explicit browser history restoration is handled by HomePage so it can
  // remount Visit while this shared store refreshes both personal lists.
  window.addEventListener('focus', handleVisibleResume)
  document.addEventListener('visibilitychange', handleVisibleResume)
  window.addEventListener('online', handleOnline)
  window.addEventListener('storage', handleStorage)

  let initialAuthEventReceived = false
  const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
    initialAuthEventReceived = true
    authResolved = true
    if (session?.access_token) void client.realtime.setAuth(session.access_token)
    Promise.resolve().then(() => activateUser(session?.user.id ?? null))
  })

  void client.auth.getSession().then(({ data }) => {
    if (!initialAuthEventReceived) {
      authResolved = true
      activateUser(data.session?.user.id ?? null)
    }
  }).catch((error: unknown) => {
    authResolved = true
    clearAuthPendingRecentTitles()
    publishSnapshot({
      loadingFavorites: false,
      loadingRecent: false,
      error: getMessageError(error),
    })
  })

  // Keep the auth subscription for the lifetime of the app. It is intentionally
  // shared by every page so route changes never create additional WebSockets.
  void subscription
}

function flushAuthPendingRecentTitles(userId: string) {
  const queuedTitles = readAuthPendingRecentTitles()
  if (!queuedTitles.length) return
  clearAuthPendingRecentTitles()

  // The pending cache is newest-first. Replay oldest-first so the most recent
  // title ends up at the front of the account's list.
  for (const title of [...queuedTitles].reverse()) {
    recordRecentlyWatched(title, userId)
  }
}

function activateUser(userId: string | null) {
  authResolved = true
  if (!userId) clearAuthPendingRecentTitles()

  if (snapshot.userId === userId) {
    if (!userId && (snapshot.loadingFavorites || snapshot.loadingRecent)) {
      publishSnapshot({ loadingFavorites: false, loadingRecent: false })
    }
    if (userId) flushAuthPendingRecentTitles(userId)
    return
  }

  revisions.favorites += 1
  revisions.recent += 1

  if (realtimeChannel && supabase) {
    void supabase.removeChannel(realtimeChannel)
    realtimeChannel = null
  }

  if (!userId) {
    publishSnapshot({
      ...EMPTY_SNAPSHOT,
      userId: null,
      loadingFavorites: false,
      loadingRecent: false,
    })
    return
  }

  const favoriteIds = applyPendingChanges('favorites', readPersonalIds('favorites', userId), userId)
  const recentIds = applyPendingChanges('recent', readPersonalIds('recent', userId), userId)
  const recentTitles = cachedRecentTitles(recentIds, userId)
  const hasFavoriteCache = favoriteIds.length > 0 || readPendingPersonalChanges('favorites', userId).length > 0
  const hasRecentCache = recentIds.length > 0 || recentTitles.length > 0 || readPendingPersonalChanges('recent', userId).length > 0

  publishSnapshot({
    userId,
    favoriteIds,
    recentIds,
    recentTitles,
    loadingFavorites: !hasFavoriteCache,
    loadingRecent: !hasRecentCache,
    error: '',
  })

  // Attach any title captured before auth finished resolving. This performs
  // the same local-first update as the Home Favorites button.
  flushAuthPendingRecentTitles(userId)

  let initialSyncFinished = false
  let needsCatchupSync = false

  void syncPersonalLists(userId).finally(() => {
    if (snapshot.userId !== userId) return
    initialSyncFinished = true
    if (needsCatchupSync) void syncPersonalLists(userId)
  })

  void connectRealtime(
    userId,
    () => {
      if (initialSyncFinished) void syncPersonalLists(userId)
      else needsCatchupSync = true
      replayPendingChanges(userId)
    },
    () => {
      void syncPersonalLists(userId)
      replayPendingChanges(userId)
    },
  )

  replayPendingChanges(userId)
}

export function usePersonalLists() {
  useEffect(() => {
    startPersonalLists()
  }, [])

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function togglePersonalFavorite(titleId: string): Promise<boolean> {
  const userId = snapshot.userId
  if (!supabase || !userId) return Promise.resolve(false)

  const before = [...snapshot.favoriteIds]
  const saved = !before.includes(titleId)
  const key = 'favorites:' + userId + ':' + titleId
  if (!rollbackSnapshots.has(key)) rollbackSnapshots.set(key, before)
  const updatedAt = createChangeVersion('favorites', userId, titleId)
  queuePendingPersonalChange('favorites', userId, titleId, saved, updatedAt)

  const change: ListChange = { kind: 'favorites', userId, titleId, present: saved, updatedAt }
  applyChange(change, true)
  enqueuePendingWrite('favorites', userId, titleId, updatedAt, before)
  return Promise.resolve(true)
}

export function recordRecentlyWatched(title: CatalogTitle, suppliedUserId: string | null): boolean {
  if (!supabase) return false

  const userId = suppliedUserId ?? snapshot.userId
  if (!userId) {
    // Don't drop a visit just because the title query finished before auth.
    // Store it temporarily until the existing session resolves.
    if (!authResolved) queueAuthPendingRecentTitle(title)
    return false
  }

  if (snapshot.userId !== userId) activateUser(userId)
  if (snapshot.userId !== userId) return false

  const titleId = title.id
  const memoryKey = recentTitleMemoryKey(userId, titleId)
  recentTitleMemory.set(memoryKey, title)
  writeRecentTitleDetails(userId, title)

  // If auth resolution just flushed this exact queued title, its ID may
  // already be at the top. Refresh the in-memory title details and avoid
  // issuing a duplicate database write.
  if (snapshot.recentIds[0] === titleId && snapshot.recentTitles.some((item) => item.id === titleId)) {
    publishSnapshot({ recentTitles: cachedRecentTitles(snapshot.recentIds, userId), loadingRecent: false })
    return true
  }

  // This is the same optimistic sequence as togglePersonalFavorite:
  // persist pending intent, update the shared snapshot synchronously,
  // then enqueue Supabase as background work.
  const before = [...snapshot.recentIds]
  const key = 'recent:' + userId + ':' + titleId
  if (!rollbackSnapshots.has(key)) rollbackSnapshots.set(key, before)

  const updatedAt = createChangeVersion('recent', userId, titleId)
  queuePendingPersonalChange('recent', userId, titleId, true, updatedAt)

  const change: ListChange = { kind: 'recent', userId, titleId, present: true, updatedAt }
  applyChange(change, true)
  enqueuePendingWrite('recent', userId, titleId, updatedAt, before)
  return true
}

export function refreshPersonalLists() {
  const userId = snapshot.userId
  if (!userId) return Promise.resolve()

  lastResumeSync = Date.now()
  publishSnapshot({ refreshing: true })
  hydrateFromCache(userId)
  replayPendingChanges(userId)

  return syncPersonalLists(userId).finally(() => {
    if (snapshot.userId === userId) publishSnapshot({ refreshing: false })
  })
}
