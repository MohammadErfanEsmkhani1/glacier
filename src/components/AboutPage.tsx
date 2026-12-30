import { useEffect, useState } from 'react'
import { getCurrentLocale, localizePath, translate } from '../lib/i18n'
import { supabase } from '../lib/supabase'
import AnimatedCount from './AnimatedCount'

type Feature = {
  number: string
  mood: string
  image: string
  imageAlt: string
  filmTitle: string
  title: string
  description: string
}

const features: Feature[] = [
  {
    number: '01',
    mood: 'Quiet power',
    image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQv0tSkQjLHCWCNNat-UqHjJWbiZQtxzcelkqZ_neGVHCUtGozF6IpdkiP1&s=10',
    imageAlt: 'A shadowy, intimate conversation from The Godfather.',
    filmTitle: 'The Godfather',
    title: 'Explore the catalogue',
    description: 'Follow a quiet clue, browse by genre, and step into the details behind the films and series that catch your attention.',
  },
  {
    number: '02',
    mood: 'A moment of joy',
    image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTsWhbSJrnfonjxZs5L9s-jtNcDGx-xNJpcTUevrR5-ZgLBogxXSqEeVCg&s=10',
    imageAlt: 'Two friends sharing a joyful moment in The Shawshank Redemption.',
    filmTitle: 'The Shawshank Redemption',
    title: 'Keep your favourites close',
    description: 'Some stories are brighter when they stay with us. Save your favourites and find them beside the titles you have recently explored.',
  },
  {
    number: '03',
    mood: 'Edge of danger',
    image: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRnNIdbSEYpUS70Ygn4vfktmaIChX7Li3Dwn7JywLhy5A&s=10',
    imageAlt: 'A tense, iconic moment from Pulp Fiction.',
    filmTitle: 'Pulp Fiction',
    title: 'Search with a memory',
    description: 'Remember a scene, a character, or a single detail? Tell Detective what you recall and search by meaning, not only by exact title.',
  },
  {
    number: '04',
    mood: 'A tender farewell',
    image: 'https://nextbestpicture.com/wp-content/uploads/2024/11/Interstellar-Movie-scaled.jpg',
    imageAlt: 'A father and daughter share an emotional farewell in Interstellar.',
    filmTitle: 'Interstellar',
    title: 'See where your taste leads',
    description: 'The stories you return to reveal connections. Your DNA map links your favourites and recently viewed titles with approved title knowledge and recommendations.',
  },
]

export default function AboutPage() {
  const isPersian = getCurrentLocale() === 'fa'
  const [catalogueCount, setCatalogueCount] = useState<number | null>(null)

  useEffect(() => {
    let active = true
    const loadCatalogueCount = async () => {
      if (!supabase) return
      try {
        const { count, error } = await supabase
          .from('titles')
          .select('id', { count: 'exact', head: true })
        if (!active || error || count === null) return
        setCatalogueCount(count)
      } catch {
        // Keep the stat unobtrusive when the catalogue count cannot be read.
      }
    }

    void loadCatalogueCount()
    window.addEventListener('glacier:catalogue-updated', loadCatalogueCount)
    return () => {
      active = false
      window.removeEventListener('glacier:catalogue-updated', loadCatalogueCount)
    }
  }, [])

  return (
    <main
      lang={isPersian ? 'fa' : 'en'}
      dir={isPersian ? 'rtl' : 'ltr'}
      className="min-h-screen px-5 pb-24 pt-32 sm:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <header className="mx-auto max-w-4xl pb-12 text-center sm:pb-16">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--accent)]">
            {translate('ABOUT GLACIER')}
          </p>
          <h1 className="mt-5 font-serif text-4xl leading-tight text-[var(--text)] sm:text-6xl">
            {translate('Find a story worth staying for.')}
          </h1>
          <p className="mx-auto mt-6 max-w-3xl text-sm leading-8 text-[var(--muted)] sm:text-base">
            {translate('Glacier is a movie and series discovery space built to help you move beyond endless scrolling. Browse the catalogue, search by what you remember, and keep the stories you want to return to close.')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href={localizePath('/categories')}
              className="inline-flex items-center justify-center rounded-full bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[#101628] transition hover:brightness-110"
            >
              {translate('Browse the catalogue')}
            </a>
            <a
              href={localizePath('/ai-discovery')}
              className="inline-flex items-center justify-center rounded-full border border-[var(--line)] px-6 py-3 text-sm font-medium text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--surface)]"
            >
              {translate('Explore Detective')}
            </a>
          </div>
          <div className="mt-7 flex justify-center">
            <div className="inline-flex items-center gap-4 rounded-full border border-[var(--line)] bg-[var(--surface)] px-5 py-3 shadow-sm">
              {catalogueCount === null ? (
                <span dir="ltr" className="font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]">—</span>
              ) : (
                <AnimatedCount
                  value={catalogueCount}
                  locale={isPersian ? 'fa-IR' : 'en-US'}
                  className="font-mono text-2xl font-semibold tabular-nums text-[var(--accent)]"
                />
              )}
              <span className="text-sm font-medium text-[var(--muted)]">{translate('Titles in the catalogue')}</span>
            </div>
          </div>
        </header>

        <section className="border-t border-[var(--line)] pt-10 sm:pt-12">
          <div className="mb-8 max-w-2xl sm:mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
              {translate('A little more personal')}
            </p>
            <h2 className={isPersian
              ? 'mt-3 text-3xl font-semibold leading-relaxed text-[var(--text)] sm:text-4xl'
              : 'mt-3 font-serif text-3xl leading-tight text-[var(--text)] sm:text-4xl'}
            >
              {translate('More than a list of titles')}
            </h2>
            <p className="mt-4 text-sm leading-8 text-[var(--muted)]">
              {translate('Every story leaves a different feeling. Glacier brings discovery, personal collections and thoughtful search together, giving every kind of story a way to find you.')}
            </p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {features.map((feature) => (
              <article
                key={feature.number}
                className="group overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-[0_12px_34px_rgba(0,0,0,.10)] transition duration-300 hover:-translate-y-1 hover:border-[color-mix(in_srgb,var(--accent)_48%,var(--line))] hover:shadow-[0_20px_48px_rgba(0,0,0,.18)]"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-[var(--page)]">
                  <img
                    src={feature.image}
                    alt={translate(feature.imageAlt)}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.04]"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07111f]/90 via-[#07111f]/15 to-[#07111f]/10" />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 sm:p-6">
                    <span className={isPersian
                      ? 'text-sm font-semibold leading-7 text-white'
                      : 'text-[10px] font-semibold uppercase tracking-[0.2em] text-white/90'}
                    >
                      {translate(feature.mood)}
                    </span>
                    <span
                      dir="ltr"
                      className="rounded-full border border-white/25 bg-black/25 px-3 py-1 font-mono text-[10px] tracking-[0.18em] text-white/90 backdrop-blur-md"
                    >
                      {feature.number}
                    </span>
                  </div>
                </div>

                <div className="border-b border-[var(--line)] px-6 py-3 sm:px-8">
                  <p className={isPersian
                    ? 'text-xs font-medium leading-6 text-[var(--muted)]'
                    : 'text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--muted)]'}
                  >
                    {translate(feature.filmTitle)}
                  </p>
                </div>

                <div className="p-6 sm:p-8">
                  <div className="flex items-center gap-3">
                    <span dir="ltr" className="font-mono text-[10px] tracking-[0.18em] text-[var(--accent)]">
                      {feature.number}
                    </span>
                    <span aria-hidden="true" className="h-px w-10 bg-[var(--line)]" />
                  </div>
                  <h3 className={isPersian
                    ? 'mt-5 text-2xl font-semibold leading-relaxed text-[var(--text)]'
                    : 'mt-5 font-serif text-2xl leading-snug text-[var(--text)]'}
                  >
                    {translate(feature.title)}
                  </h3>
                  <p className="mt-3 text-sm leading-8 text-[var(--muted)]">
                    {translate(feature.description)}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10 rounded-3xl border border-[var(--line)] bg-[var(--section)] px-6 py-9 sm:mt-14 sm:px-10 sm:py-12">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
            {translate('Always evolving')}
          </p>
          <h2 className={isPersian
            ? 'mt-3 text-3xl font-semibold leading-relaxed text-[var(--text)] sm:text-4xl'
            : 'mt-3 font-serif text-3xl leading-tight text-[var(--text)] sm:text-4xl'}
          >
            {translate('A project that grows with discovery')}
          </h2>
          <p className="mt-4 max-w-3xl text-sm leading-8 text-[var(--muted)]">
            {translate('Glacier is an evolving project. The catalogue and discovery tools may change as features improve; recommendations and search results depend on the information available to the system.')}
          </p>
        </section>
      </div>
    </main>
  )
}
