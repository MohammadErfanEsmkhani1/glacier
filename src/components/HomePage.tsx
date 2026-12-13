import Hero from './Hero'
import Exhibit from './Exhibit'
import Visit from './Visit'
import Mission from './Mission'

export default function HomePage({ visitReloadKey }: { visitReloadKey: number }) {
  return (
    <main>
      <Hero />
      <Exhibit />
      <Visit key={visitReloadKey} />
      <Mission />
    </main>
  )
}
