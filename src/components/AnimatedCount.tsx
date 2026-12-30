import { useEffect, useRef, useState } from 'react'

type AnimatedCountProps = {
  value: number
  locale?: string
  className?: string
  ariaLive?: 'off' | 'polite' | 'assertive'
}

export default function AnimatedCount({
  value,
  locale = 'en-US',
  className,
  ariaLive,
}: AnimatedCountProps) {
  const countRef = useRef<HTMLSpanElement | null>(null)
  const hasAnimated = useRef(false)
  const [displayedCount, setDisplayedCount] = useState(0)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const element = countRef.current
    if (!element) return

    if (!('IntersectionObserver' in window)) {
      setIsVisible(true)
      return
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return
      setIsVisible(true)
      observer.disconnect()
    }, { threshold: 0.3 })

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!isVisible || !Number.isFinite(value)) return

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplayedCount(value)
      hasAnimated.current = true
      return
    }

    if (hasAnimated.current) {
      setDisplayedCount(value)
      return
    }

    const duration = 1600
    const startedAt = performance.now()
    let animationFrame = 0

    const animate = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1)
      const easedProgress = 1 - Math.pow(1 - progress, 3)
      setDisplayedCount(Math.round(value * easedProgress))

      if (progress < 1) {
        animationFrame = window.requestAnimationFrame(animate)
      } else {
        hasAnimated.current = true
      }
    }

    animationFrame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(animationFrame)
  }, [value, isVisible])

  return (
    <span ref={countRef} dir="ltr" className={className} aria-live={ariaLive}>
      {new Intl.NumberFormat(locale).format(displayedCount)}
    </span>
  )
}

export function AnimatedCountText({
  text,
  value,
  locale = 'en-US',
}: {
  text: string
  value: number
  locale?: string
}) {
  const placeholder = '{count}'
  const placeholderIndex = text.indexOf(placeholder)

  if (placeholderIndex === -1) return <>{text}</>

  return (
    <>
      {text.slice(0, placeholderIndex)}
      <AnimatedCount value={value} locale={locale} />
      {text.slice(placeholderIndex + placeholder.length)}
    </>
  )
}
