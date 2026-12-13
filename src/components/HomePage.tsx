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

      // Refresh both lists in the shared store. The section keeps its existing
      // content visible and shows its small in-section indicator during sync.
      const refreshRequest = refresh()

      // Remount only Visit. Hero, Exhibit, Mission, and the page shell stay put.
      setVisitKey((current) => current + 1)
      void refreshRequest
    }

    window.addEventListener('glacier:history-refresh', reloadVisitSection)

    // pageshow may run before this lazy component is ready.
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
