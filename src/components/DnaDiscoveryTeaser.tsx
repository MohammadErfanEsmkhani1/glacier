import type { MouseEvent } from 'react'
import { getCurrentLocale, translate } from '../lib/i18n'

type Props = {
  hasTaste: boolean
}

export default function DnaDiscoveryTeaser({ hasTaste }: Props) {
  const isPersian = getCurrentLocale() === 'fa'
  const heading = hasTaste ? 'See how your stories connect' : 'Your DNA starts with what you save.'
  const description = hasTaste
    ? 'Your saved and explored titles shape this personal map. Follow the connections to discover what links them.'
    : 'Save a few favourites or explore title pages to begin building your personal taste map.'
  const action = hasTaste ? 'Explore your DNA' : 'Start building your DNA'

  function handleExplore(event: MouseEvent<HTMLAnchorElement>) {
    event.preventDefault()
    const target = document.getElementById('dna-taste')
    if (!target) return

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  return (
    <section className="mx-auto mt-5 w-full max-w-4xl" dir={isPersian ? 'rtl' : 'ltr'}>
      <div className="relative flex flex-col gap-4 overflow-hidden rounded-[1.4rem] border border-[var(--line)] bg-[var(--surface)] p-4 shadow-[0_12px_36px_rgba(0,0,0,.1)] sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 opacity-70"
          style={{
            width: '48%',
            insetInlineEnd: 0,
            background: 'radial-gradient(ellipse at 70% 50%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 72%)',
          }}
        />

        <div className="relative z-10 flex min-w-0 items-center gap-3 sm:gap-5">
          <div className="grid h-[82px] w-[100px] shrink-0 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--page)] sm:h-[96px] sm:w-[124px]">
            <svg aria-hidden="true" viewBox="0 0 160 110" className="h-full w-full" fill="none">
              <ellipse cx="80" cy="55" rx="66" ry="39" stroke="var(--accent)" strokeOpacity=".2" strokeDasharray="2 6" />
              <ellipse cx="80" cy="55" rx="43" ry="26" stroke="var(--accent)" strokeOpacity=".12" strokeDasharray="2 5" />
              <path d="M80 55 25 25M80 55 35 82M80 55 135 28M80 55 128 83M80 55 78 12" stroke="var(--accent)" strokeOpacity=".48" strokeWidth="1.5" strokeLinecap="round" />
              <path d="M25 25Q49 8 78 12M35 82Q80 101 128 83M135 28Q119 54 128 83" stroke="var(--accent)" strokeOpacity=".2" strokeWidth="1" strokeDasharray="3 5" />
              <circle cx="80" cy="55" r="23" stroke="var(--accent)" strokeOpacity=".22" />
              <circle cx="80" cy="55" r="15" fill="var(--surface)" stroke="var(--accent)" strokeOpacity=".72" strokeWidth="1.5" />
              <circle cx="80" cy="55" r="5" fill="var(--accent)" />
              <circle cx="25" cy="25" r="7" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
              <circle cx="35" cy="82" r="6" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
              <circle cx="135" cy="28" r="7" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
              <circle cx="128" cy="83" r="6" fill="var(--surface)" stroke="var(--accent)" strokeWidth="1.5" />
              <circle cx="78" cy="12" r="4" fill="var(--accent)" />
              <circle cx="25" cy="25" r="2" fill="var(--accent)" />
              <circle cx="35" cy="82" r="2" fill="var(--accent)" />
              <circle cx="135" cy="28" r="2" fill="var(--accent)" />
              <circle cx="128" cy="83" r="2" fill="var(--accent)" />
            </svg>
          </div>

          <div className="min-w-0">
            <p className="text-[9px] font-semibold uppercase tracking-[.24em] text-[var(--accent)] sm:text-[10px]">{translate('DNA TASTE MAP')}</p>
            <h2 className="mt-1 font-serif text-lg leading-tight text-[var(--text)] sm:text-xl">{translate(heading)}</h2>
            <p className="mt-1.5 max-w-xl text-xs leading-5 text-[var(--muted)] sm:text-sm sm:leading-6">{translate(description)}</p>
          </div>
        </div>

        <a
          href="#dna-taste"
          onClick={handleExplore}
          className="relative z-10 inline-flex w-fit shrink-0 items-center justify-center gap-2 self-start rounded-full border border-[var(--accent)]/45 bg-[var(--accent)]/10 px-4 py-2.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--accent)] hover:bg-[var(--accent)]/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none sm:self-center"
        >
          {translate(action)}
          <svg aria-hidden="true" viewBox="0 0 20 20" className={['h-4 w-4', isPersian ? 'rotate-180' : ''].join(' ')} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 10h12M10 4l6 6-6 6" />
          </svg>
        </a>
      </div>
    </section>
  )
}
