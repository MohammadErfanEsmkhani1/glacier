import { getCurrentLocale, localizePath, translate } from '../lib/i18n'

type Feature = {
  number: string
  title: string
  description: string
}

const features: Feature[] = [
  {
    number: '01',
    title: 'Explore the catalogue',
    description: 'Browse films and series, explore categories, and open title pages for the details available on each title.',
  },
  {
    number: '02',
    title: 'Search with a memory',
    description: 'Detective (AI Discovery) lets you describe a scene, a character, or a plot detail. It searches by meaning, not only by exact title matches.',
  },
  {
    number: '03',
    title: 'Keep your favourites close',
    description: 'Create an account to save the films and series you love, then find them alongside the titles you have recently explored.',
  },
  {
    number: '04',
    title: 'See where your taste leads',
    description: 'Your personal DNA map connects recommendations to approved knowledge about titles, using the favourites and recently viewed titles in your account.',
  },
]

export default function AboutPage() {
  const isPersian = getCurrentLocale() === 'fa'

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
        </header>

        <section className="border-t border-[var(--line)] pt-10 sm:pt-12">
          <div className="mb-8 max-w-2xl sm:mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
              {translate('A little more personal')}
            </p>
            <h2 className="mt-3 font-serif text-3xl leading-tight text-[var(--text)] sm:text-4xl">
              {translate('More than a list of titles')}
            </h2>
            <p className="mt-4 text-sm leading-7 text-[var(--muted)]">
              {translate('A catalogue is a starting point. Glacier brings together browsing, title details, and discovery tools so you can move from a small clue to your next film or series.')}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {features.map((feature) => (
              <article
                key={feature.number}
                className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8"
              >
                <div className="flex items-center justify-between gap-4">
                  <span
                    dir="ltr"
                    className="font-mono text-xs tracking-[0.18em] text-[var(--accent)]"
                  >
                    {feature.number}
                  </span>
                  <span aria-hidden="true" className="h-px w-12 bg-[var(--line)]" />
                </div>
                <h3 className="mt-7 font-serif text-2xl leading-snug text-[var(--text)]">
                  {translate(feature.title)}
                </h3>
                <p className="mt-3 text-sm leading-7 text-[var(--muted)]">
                  {translate(feature.description)}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="mt-10 rounded-3xl border border-[var(--line)] bg-[var(--section)] px-6 py-9 sm:mt-14 sm:px-10 sm:py-12">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent)]">
            {translate('Always evolving')}
          </p>
          <h2 className="mt-3 font-serif text-3xl leading-tight text-[var(--text)] sm:text-4xl">
            {translate('A project that grows with discovery')}
          </h2>
          <p className="mt-4 max-w-3xl text-sm leading-7 text-[var(--muted)]">
            {translate('Glacier is an evolving project. The catalogue and discovery tools may change as features improve; recommendations and search results depend on the information available to the system.')}
          </p>
        </section>
      </div>
    </main>
  )
}
