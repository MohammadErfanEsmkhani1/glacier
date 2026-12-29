import { Suspense } from 'react'
import { componentRegistry } from '../componentRegistry'
import Hero from './Hero'
import Exhibit from './Exhibit'
import Mission from './Mission'
import AdSlot from './AdSlot'

const VisitSection = componentRegistry.Visit

export default function HomePage({ visitReloadKey }: { visitReloadKey: number }) {
  return (
    <main>
      <Hero />
      <Exhibit />
      <AdSlot placement="home-between-recommendations-and-my-movies" />
      <Suspense fallback={<div data-preloader-pending="true" className="flex min-h-48 items-center justify-center text-sm text-[var(--muted)]">Loading your personal section…</div>}>
        <VisitSection key={visitReloadKey} />
      </Suspense>
      <Mission />
    </main>
  )
}
