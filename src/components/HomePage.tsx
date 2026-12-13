import { useEffect, useState } from 'react'
import { useFavorites } from '../lib/favorites'
import Hero from './Hero'
import Exhibit from './Exhibit'
import Visit from './Visit'
import Mission from './Mission'

type GlacierWindow = Window & {
  __glacierVisitReloadPending?: boolean
}

export default function HomePage() {
  const { refresh } = useFavorites()
  const [visitKey, setVisitKey] = useState(0)

  useEffect(() => {
    const browserWindow = window as GlacierWindow

    const reloadVisitSection = () => {
      browserWindow.__glacierVisitReloadPending = false

      // refresh() updates the shared store from cache first, then fetches both
      // Favorites and Recently Watched together from Supabase.
      const refreshRequest = refresh()

      // Remount only Visit. The rest of the Home page stays mounted.
      setVisitKey((current) => current + 1)
      void refreshRequest
    }

    window.addEventListener('glacier:history-refresh', reloadVisitSection)

    // The pageshow event can happen before the lazy HomePage finishes mounting.
    // Consume a pending signal in that case instead of losing the refresh.
    if (browserWindow.__glacierVisitReloadPending) {
      reloadVisitSection()
    }

    return () => {
      window.removeEventListener('glacier:history-refresh', reloadVisitSection)
    }
  }, [refresh])

  return (
    <main>
      <Hero />
      <Exhibit />
      <Visit key={visitKey} />
      <Mission />
    </main>
  )
}
