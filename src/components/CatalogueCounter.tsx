import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCurrentLocale, translate } from '../lib/i18n'
import AnimatedCount from './AnimatedCount'

export default function CatalogueCounter() {
  const [count, setCount] = useState<number | null>(null)
  const isPersian = getCurrentLocale() === 'fa'

  useEffect(() => {
    let active = true
    const loadCount = async () => {
      if (!supabase) return
      try {
        const { count: total, error } = await supabase
          .from('titles')
          .select('id', { count: 'exact', head: true })
        if (!active || error || total === null) return
        setCount(total)
      } catch {
        // Keep the counter quiet if the public catalogue count is unavailable.
      }
    }

    void loadCount()
    window.addEventListener('glacier:catalogue-updated', loadCount)
    return () => {
      active = false
      window.removeEventListener('glacier:catalogue-updated', loadCount)
    }
  }, [])

  return (
    <section
      aria-label={translate('Catalogue statistics')}
      className="px-6 pb-3 pt-10 md:px-10 md:pb-4 md:pt-14"
    >
      <div className="mx-auto max-w-6xl">
        <div className="rounded-3xl border border-[var(--line)] bg-[var(--section)] px-6 py-7 text-center shadow-[0_12px_34px_rgba(0,0,0,.08)] sm:py-9">
          {count === null ? (
            <span
              dir="ltr"
              className="block font-mono text-4xl font-semibold tabular-nums tracking-tight text-[var(--accent)] sm:text-5xl"
              aria-live="polite"
            >
              —
            </span>
          ) : (
            <AnimatedCount
              value={count}
              locale={isPersian ? 'fa-IR' : 'en-US'}
              className="block font-mono text-4xl font-semibold tabular-nums tracking-tight text-[var(--accent)] sm:text-5xl"
              ariaLive="polite"
            />
          )}
          <p className="mt-2 text-sm font-medium text-[var(--muted)] sm:text-base">
            {translate('Titles in the catalogue')}
          </p>
        </div>
      </div>
    </section>
  )
}
