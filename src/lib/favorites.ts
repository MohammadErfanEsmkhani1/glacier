import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { readPersonalIds, writePersonalIds } from './personalCache'

type FavoriteChange = { userId: string; titleId: string; saved: boolean }
const FAVORITES_EVENT = 'glacier:favorites-updated'

function fetchFavorites(id: string) {
  return supabase!.from('user_favorites').select('title_id').eq('user_id', id).order('created_at', { ascending: false })
}

let favoritesRequest: { userId: string; promise: ReturnType<typeof fetchFavorites> } | null = null

function applyFavoriteChange(current: string[], change: FavoriteChange) {
  if (change.saved) return current.includes(change.titleId) ? current : [change.titleId, ...current]
  return current.filter((id) => id !== change.titleId)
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

    const cached = readPersonalIds('favorites', id)
    if (cached.length) {
      setFavoriteIds(cached)
      setLoading(false)
    } else {
      setLoading(true)
    }

    if (!favoritesRequest || favoritesRequest.userId !== id) {
      favoritesRequest = { userId: id, promise: fetchFavorites(id) }
    }
    const request = favoritesRequest
    const { data, error: queryError } = await request.promise
    if (favoritesRequest?.promise === request.promise) favoritesRequest = null

    if (currentUserId.current !== id) return
    if (queryError) {
      setError(queryError.message)
    } else {
      setError('')
      const ids = (data ?? []).map((row) => row.title_id)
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

    let refreshingOnReturn = false
    const refreshOnReturn = () => {
      if (document.visibilityState !== 'visible' || refreshingOnReturn) return
      const id = currentUserId.current
      if (!id) return
      refreshingOnReturn = true
      void load(id).finally(() => { refreshingOnReturn = false })
    }
    window.addEventListener('pageshow', refreshOnReturn)
    window.addEventListener('focus', refreshOnReturn)
    window.addEventListener('popstate', refreshOnReturn)
    document.addEventListener('visibilitychange', refreshOnReturn)

    const sync = (id: string | null) => {
      if (!active || currentUserId.current === id) return
      currentUserId.current = id
      pendingTitles.current.clear()
      setUserId(id)
      setFavoriteIds(id ? readPersonalIds('favorites', id) : [])
      setError('')
      if (!id) {
        setLoading(false)
        return
      }
      setLoading(readPersonalIds('favorites', id).length === 0)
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
      window.removeEventListener('pageshow', refreshOnReturn)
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
    pendingTitles.current.add(titleId)
    setError('')
    setFavoriteIds((current) => {
      const next = applyFavoriteChange(current, change)
      writePersonalIds('favorites', id, next)
      return next
    })
    window.dispatchEvent(new CustomEvent(FAVORITES_EVENT, { detail: change }))

    const result = shouldSave
      ? await supabase.from('user_favorites').insert({ user_id: id, title_id: titleId })
      : await supabase.from('user_favorites').delete().eq('user_id', id).eq('title_id', titleId)

    pendingTitles.current.delete(titleId)
    if (currentUserId.current !== id) return false
    if (result.error && !navigator.onLine) return true

    if (result.error) {
      const rollback: FavoriteChange = { ...change, saved: !shouldSave }
      setFavoriteIds((current) => {
        const next = applyFavoriteChange(current, rollback)
        writePersonalIds('favorites', id, next)
        return next
      })
      window.dispatchEvent(new CustomEvent(FAVORITES_EVENT, { detail: rollback }))
      setError(result.error.message)
      return false
    }

    return true
  }, [favoriteIds, userId])

  return { userId, favoriteIds, loading, error, toggleFavorite, refresh: () => load(userId) }
}
