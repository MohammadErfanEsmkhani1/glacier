import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCurrentLocale, translate } from '../lib/i18n'

export default function CatalogueCounter() {
  const sectionRef = useRef<HTMLElement | null>(null)
  const hasAnimated = useRef(false)
  const [count, setCount] = useState<number | null>(null)
  const [displayedCount, setDisplayedCount] = useState(0)
  const [isVisible, setIsVisible] = useState(false)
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

  useEffect(() => {
    const section = sectionRef.current
    if (!section) return

    if (!('IntersectionObserver' in window)) {
      setIsVisible(true)
      return
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return
      setIsVisible(true)
      observer.disconnect()
    }, { threshold: 0.3 })

    observer.observe(section)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (count === null || !isVisible) return

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplayedCount(count)
      hasAnimated.current = true
      return
    }

    if (hasAnimated.current) {
      setDisplayedCount(count)
      return
    }

    const duration = 1600
    const startedAt = performance.now()
    let animationFrame = 0

    const animate = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1)
      const easedProgress = 1 - Math.pow(1 - progress, 3)
      setDisplayedCount(Math.round(count * easedProgress))

      if (progress < 1) {
        animationFrame = window.requestAnimationFrame(animate)
      } else {
        hasAnimated.current = true
      }
    }

    animationFrame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(animationFrame)
  }, [count, isVisible])

  const formattedCount = new Intl.NumberFormat(isPersian ? 'fa-IR' : 'en-US').format(displayedCount)

  return (
    <section
      ref={sectionRef}
      aria-label={translate('Catalogue statistics')}
      className="px-6 pb-3 pt-10 md:px-10 md:pb-4 md:pt-14"
    >
      <div className="mx-auto max-w-6xl">
        <div className="rounded-3xl border border-[var(--line)] bg-[var(--section)] px-6 py-7 text-center shadow-[0_12px_34px_rgba(0,0,0,.08)] sm:py-9">
          <span
            dir="ltr"
            className="block font-mono text-4xl font-semibold tabular-nums tracking-tight text-[var(--accent)] sm:text-5xl"
            aria-live="polite"
          >
            {count === null ? '—' : formattedCount}
          </span>
          <p className="mt-2 text-sm font-medium text-[var(--muted)] sm:text-base">
            {translate('Titles in the catalogue')}
          </p>
        </div>
      </div>
    </section>
  )
}
