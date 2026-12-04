import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import {
  clearPendingPersonalChange,
  queuePendingPersonalChange,
  readPendingPersonalChanges,
  readPersonalIds,
  writePersonalIds,
} from './personalCache'

type FavoriteChange = { userId: string; titleId: string; saved: boolean }
const FAVORITES_EVENT = 'glacier:favorites-updated'

function fetchFavorites(id: string) {
  return supabase!.from('user_favorites').select('title_id').eq('user_id', id).order('created_at', { ascending: false })
}

let favoritesLoadVersion = 0

function applyFavoriteChange(current: string[], change: FavoriteChange) {
  if (change.saved) return current.includes(change.titleId) ? current : [change.titleId, ...current]
  return current.filter((id) => id !== change.titleId)
}

function applyPendingFavoriteChanges(ids: string[], userId: string) {
  return readPendingPersonalChanges('favorites', userId)
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .reduce(
      (current, pending) => applyFavoriteChange(current, {
        userId,
        titleId: pending.titleId,
        saved: pending.present,
      }),
      ids,
    )
}

async function persistFavoriteChange(userId: string, titleId: string, saved: boolean) {
  if (!supabase) return { error: new Error('Supabase is not configured.') }
  if (saved) {
    return await supabase.from('user_favorites').upsert(
      { user_id: userId, title_id: titleId },
      { onConflict: 'user_id,title_id', ignoreDuplicates: true },
    )
  }
  return await supabase.from('user_favorites').delete().eq('user_id', userId).eq('title_id', titleId)
}

export function useFavorites() {
  const [userId, setUserId] = useState<string | null>(null)
  const [favoriteIds, setFavoriteIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const currentUserId = useRef<string | null>(null)
  const pendingTitles = useRef(new Set<string>())

  const load = useCallback(async (id: string | null) => {
    if (!supabase || !id) {
      setFavoriteIds([])
      setLoading(false)
      return
    }

    const requestVersion = ++favoritesLoadVersion
    const cached = applyPendingFavoriteChanges(readPersonalIds('favorites', id), id)
    const pending = readPendingPersonalChanges('favorites', id)
    if (cached.length || pending.length) {
      setFavoriteIds(cached)
      setLoading(false)
    } else {
      setLoading(true)
    }

    // Replay optimistic changes before reading the server. This prevents an
    // older database response from erasing a save made just before Back.
    await Promise.all(pending.map(async (change) => {
      try {
        const result = await persistFavoriteChange(id, change.titleId, change.present)
        if (!result.error) {
          clearPendingPersonalChange('favorites', id, change.titleId, change.updatedAt)
        } else {
          setError(result.error.message)
        }
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : 'A favorite is still waiting to sync.')
      }
    }))

    if (currentUserId.current !== id || requestVersion !== favoritesLoadVersion) return
    const { data, error: queryError } = await fetchFavorites(id)

    // Ignore any response from an older request that finished out of order.
    if (currentUserId.current !== id || requestVersion !== favoritesLoadVersion) return
    if (queryError) {
      setError(queryError.message)
    } else {
      setError('')
      const ids = applyPendingFavoriteChanges((data ?? []).map((row) => row.title_id), id)
      setFavoriteIds(ids)
      writePersonalIds('favorites', id, ids)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let active = true
    const onFavoriteChange = (event: Event) => {
      const change = (event as CustomEvent<FavoriteChange>).detail
      if (!change || change.userId !== currentUserId.current) return
      setFavoriteIds((current) => {
        const next = applyFavoriteChange(current, change)
        writePersonalIds('favorites', change.userId, next)
        return next
      })
    }
    window.addEventListener(FAVORITES_EVENT, onFavoriteChange)

    const refreshCachedFavorites = () => {
      const id = currentUserId.current
      if (!id) return
      const cached = applyPendingFavoriteChanges(readPersonalIds('favorites', id), id)
      setFavoriteIds(cached)
    }

    let refreshingOnReturn = false
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible' || refreshingOnReturn) return
      const id = currentUserId.current
      if (!id) return
      refreshCachedFavorites()
      refreshingOnReturn = true
      void load(id).finally(() => { refreshingOnReturn = false })
    }
    const refreshOnPageShow = () => {
      refreshCachedFavorites()
      const id = currentUserId.current
      if (!id) return
      // Always start a fresh read on browser Back, even if an older request
      // is still in flight. load() invalidates that older response immediately.
      refreshingOnReturn = true
      void load(id).finally(() => { refreshingOnReturn = false })
    }
    window.addEventListener('pageshow', refreshOnPageShow)
    window.addEventListener('focus', refreshOnReturn)
    window.addEventListener('popstate', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)

    const sync = (id: string | null) => {
      if (!active || currentUserId.current === id) return
      currentUserId.current = id
      pendingTitles.current.clear()
      setUserId(id)
      setFavoriteIds(id ? applyPendingFavoriteChanges(readPersonalIds('favorites', id), id) : [])
      setError('')
      if (!id) {
        setLoading(false)
        return
      }
      const cached = readPersonalIds('favorites', id)
      const pending = readPendingPersonalChanges('favorites', id)
      setLoading(cached.length === 0 && pending.length === 0)
      void load(id)
    }

    void supabase.auth.getSession().then(({ data }) => {
      if (active) sync(data.session?.user.id ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      Promise.resolve().then(() => sync(session?.user.id ?? null))
    })

    return () => {
      active = false
      currentUserId.current = null
      window.removeEventListener(FAVORITES_EVENT, onFavoriteChange)
      window.removeEventListener('pageshow', refreshOnPageShow)
      window.removeEventListener('focus', refreshOnReturn)
      window.removeEventListener('popstate', refreshOnReturn)
      document.removeEventListener('visibilitychange', refreshOnReturn)
      subscription.unsubscribe()
    }
  }, [load])

  const toggleFavorite = useCallback(async (titleId: string) => {
    const id = userId
    if (!supabase || !id || currentUserId.current !== id || pendingTitles.current.has(titleId)) return false

    const shouldSave = !favoriteIds.includes(titleId)
    const change: FavoriteChange = { userId: id, titleId, saved: shouldSave }
    const updatedAt = queuePendingPersonalChange('favorites', id, titleId, shouldSave)
    pendingTitles.current.add(titleId)
    setError('')
    setFavoriteIds((current) => {
      const next = applyFavoriteChange(current, change)
      writePersonalIds('favorites', id, next)
      return next
    })
    window.dispatchEvent(new CustomEvent(FAVORITES_EVENT, { detail: change }))

    let result: Awaited<ReturnType<typeof persistFavoriteChange>>
    try {
      result = await persistFavoriteChange(id, titleId, shouldSave)
    } catch (requestError) {
      result = { error: requestError instanceof Error ? requestError : new Error('The favorite could not be saved.') }
    }

    pendingTitles.current.delete(titleId)
    if (!result.error) {
      clearPendingPersonalChange('favorites', id, titleId, updatedAt)
      return currentUserId.current === id
    }
    if (!navigator.onLine) return true

    // Another restored page may already have replayed and confirmed this
    // change. An older request must not roll back that newer successful save.
    const stillPending = readPendingPersonalChanges('favorites', id)
      .some((change) => change.titleId === titleId && change.updatedAt === updatedAt)
    if (!stillPending) return true

    clearPendingPersonalChange('favorites', id, titleId, updatedAt)
    if (currentUserId.current !== id) return false
    const rollback: FavoriteChange = { ...change, saved: !shouldSave }
    setFavoriteIds((current) => {
      const next = applyFavoriteChange(current, rollback)
      writePersonalIds('favorites', id, next)
      return next
    })
    window.dispatchEvent(new CustomEvent(FAVORITES_EVENT, { detail: rollback }))
    setError(result.error.message)
    return false
  }, [favoriteIds, userId])

  return { userId, favoriteIds, loading, error, toggleFavorite, refresh: () => load(userId) }
}
