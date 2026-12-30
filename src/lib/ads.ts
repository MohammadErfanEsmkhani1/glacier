import { useEffect, useState } from 'react'
import { isSupabaseConfigured, supabase } from './supabase'

type AdsListener = (enabled: boolean) => void

let adsEnabledCache: boolean | null = null
let adsLoadPromise: Promise<boolean> | null = null
const adsListeners = new Set<AdsListener>()

function notifyAdsListeners(enabled: boolean) {
  adsEnabledCache = enabled
  adsListeners.forEach((listener) => listener(enabled))
}

/** Update the shared client-side setting immediately after an admin change. */
export function setAdsEnabledGlobally(enabled: boolean, persist = true) {
  notifyAdsListeners(enabled)
  adsLoadPromise = Promise.resolve(enabled)
  if (persist && typeof window !== 'undefined') {
    try {
      localStorage.setItem('glacier-ads-enabled', String(enabled))
    } catch {
      // The in-memory setting still applies when browser storage is unavailable.
    }
  }
}

async function loadAdsEnabled(): Promise<boolean> {
  if (adsEnabledCache !== null) return adsEnabledCache
  if (!isSupabaseConfigured || !supabase) {
    notifyAdsListeners(false)
    return false
  }
  if (!adsLoadPromise) {
    adsLoadPromise = (async () => {
      try {
        const { data, error } = await supabase
          .from('site_settings')
          .select('ads_enabled')
          .eq('id', true)
          .maybeSingle()
        // A newer admin/storage update wins over an older in-flight read.
        if (adsEnabledCache !== null) return adsEnabledCache
        // Before the migration is applied, preserve the current presentation.
        if (error || !data) {
          notifyAdsListeners(true)
          return true
        }
        const enabled = data.ads_enabled !== false
        notifyAdsListeners(enabled)
        return enabled
      } catch {
        if (adsEnabledCache !== null) return adsEnabledCache
        notifyAdsListeners(true)
        return true
      }
    })()
  }
  return adsLoadPromise
}

/** Shared across every ad placement so all pages switch together. */
export function useAdsEnabled() {
  const [enabled, setEnabled] = useState(() => adsEnabledCache ?? false)

  useEffect(() => {
    adsListeners.add(setEnabled)
    const syncOtherTab = (event: StorageEvent) => {
      if (event.key !== 'glacier-ads-enabled' || event.newValue === null) return
      setAdsEnabledGlobally(event.newValue === 'true', false)
    }
    window.addEventListener('storage', syncOtherTab)
    void loadAdsEnabled().then(setEnabled)
    return () => {
      adsListeners.delete(setEnabled)
      window.removeEventListener('storage', syncOtherTab)
    }
  }, [])

  return enabled
}
