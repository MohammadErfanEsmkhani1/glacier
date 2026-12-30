import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { getBrandIconGlyph, useSectionCopy, useSectionCopyReady, useSiteBranding } from '../lib/siteStorage'
import { localizePath, translate } from '../lib/i18n'
export default function Hero() {
  const heroVideoRef = useRef<HTMLVideoElement>(null)
  const heroVideoNextRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const video = heroVideoRef.current
    const nextVideo = heroVideoNextRef.current
    if (!video || !nextVideo) return

    const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    const mobileVideoQuery = window.matchMedia('(max-width: 615px)')
    if (motionPreference.matches || connection?.saveData) return

    let disposed = false
    let activeSource: string | null = null
    let idleHandle: number | null = null
    let fallbackHandle: number | null = null
    let observer: IntersectionObserver | null = null
    let activeVideo = video
    let standbyVideo = nextVideo
    let transitionStarted = false
    const fadeDuration = 1.6

    const onTimeUpdate = (event: Event) => {
      const current = event.currentTarget as HTMLVideoElement
      if (disposed || current !== activeVideo || transitionStarted || !Number.isFinite(current.duration)) return
      if (current.duration - current.currentTime <= fadeDuration) {
        transitionStarted = true
        standbyVideo.currentTime = 0
        void standbyVideo.play().catch(() => {
          standbyVideo.style.opacity = '0'
          activeVideo.style.opacity = '1'
          transitionStarted = false
        })
        standbyVideo.style.opacity = '1'
        activeVideo.style.opacity = '0'
      }
    }

    const onEnded = (event: Event) => {
      if (disposed || event.currentTarget !== activeVideo) return
      if (transitionStarted) {
        activeVideo.pause()
        activeVideo.style.opacity = '0'
        standbyVideo.style.opacity = '1'
        const previousVideo = activeVideo
        activeVideo = standbyVideo
        standbyVideo = previousVideo
        standbyVideo.currentTime = 0
      } else {
        activeVideo.currentTime = 0
        void activeVideo.play().catch(() => {
          // Keep the poster visible if playback is unavailable.
        })
      }
      transitionStarted = false
    }

    video.addEventListener('timeupdate', onTimeUpdate)
    nextVideo.addEventListener('timeupdate', onTimeUpdate)
    video.addEventListener('ended', onEnded)
    nextVideo.addEventListener('ended', onEnded)

    const attachAndPlay = () => {
      const requestedSource = `${import.meta.env.BASE_URL}${mobileVideoQuery.matches ? 'Phone%20Hero2.mp4' : 'hero2.mp4'}`
      if (disposed || activeSource === requestedSource) return

      activeSource = requestedSource
      transitionStarted = false
      activeVideo = video
      standbyVideo = nextVideo
      video.pause()
      nextVideo.pause()
      video.style.opacity = '1'
      nextVideo.style.opacity = '0'
      video.src = requestedSource
      nextVideo.src = requestedSource
      video.load()
      nextVideo.load()
      void video.play().catch(() => {
        // Keep the poster visible if autoplay is unavailable.
      })
    }

    const onBreakpointChange = () => {
      if (activeSource !== null) attachAndPlay()
    }

    mobileVideoQuery.addEventListener('change', onBreakpointChange)

    const scheduleLoad = () => {
      const idleWindow = window as Window & {
        requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
        cancelIdleCallback?: (handle: number) => void
      }
      if (idleWindow.requestIdleCallback) {
        idleHandle = idleWindow.requestIdleCallback(attachAndPlay, { timeout: 1800 })
      } else {
        fallbackHandle = window.setTimeout(attachAndPlay, 650)
      }
    }

    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer?.disconnect()
          scheduleLoad()
        }
      }, { rootMargin: '180px 0px' })
      observer.observe(video)
    } else {
      scheduleLoad()
    }

    return () => {
      disposed = true
      observer?.disconnect()
      mobileVideoQuery.removeEventListener('change', onBreakpointChange)
      video.removeEventListener('timeupdate', onTimeUpdate)
      nextVideo.removeEventListener('timeupdate', onTimeUpdate)
      video.removeEventListener('ended', onEnded)
      nextVideo.removeEventListener('ended', onEnded)
      video.pause()
      nextVideo.pause()
      const idleWindow = window as Window & {
        cancelIdleCallback?: (handle: number) => void
      }
      if (idleHandle !== null) idleWindow.cancelIdleCallback?.(idleHandle)
      if (fallbackHandle !== null) window.clearTimeout(fallbackHandle)
    }
  }, [])

  const copy = useSectionCopy('homeHero')
  const branding = useSiteBranding()
  const copyReady = useSectionCopyReady('homeHero')
  return (
    <section id="home" data-preloader-pending={copyReady ? undefined : 'true'} className="relative flex min-h-[100svh] w-full flex-col overflow-hidden bg-[var(--page)]">
      <video
        ref={heroVideoRef}
        className="hero-video-layer hero-video-layer-active pointer-events-none absolute inset-0 h-full w-full object-cover"
        muted
        playsInline
        preload="none"
        poster={`${import.meta.env.BASE_URL}images/hero-poster.svg`}
        aria-hidden="true"
        tabIndex={-1}
      />
      <video
        ref={heroVideoNextRef}
        className="hero-video-layer hero-video-layer-next pointer-events-none absolute inset-0 h-full w-full object-cover"
        muted
        playsInline
        preload="none"
        aria-hidden="true"
        tabIndex={-1}
      />
      <div className="hero-atmosphere absolute inset-0" aria-hidden="true">
        <div className="hero-atmosphere-clouds" />
      </div>
      <div aria-hidden="true" className="hero-theme-overlay pointer-events-none absolute inset-0" />
      <div aria-hidden="true" className="absolute inset-0 bg-black/25" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(0,0,0,.28)_0%,transparent_24%,transparent_61%,rgba(0,0,0,.48)_100%)]" />
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(to_right,rgba(0,0,0,.18)_0%,transparent_20%,transparent_80%,rgba(0,0,0,.18)_100%)]" />
      <div aria-hidden="true" className="hero-color-shader pointer-events-none absolute inset-0 z-[1]" />
      <div className="relative z-10 flex min-h-[100svh] flex-1 flex-col items-center justify-center px-6 pb-28 pt-32 text-center">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.1, ease: 'easeOut' }} className="mb-7 flex flex-col items-center gap-3">
          <div className="flex items-center gap-3"><span className="text-2xl text-white">{getBrandIconGlyph(branding.icon)}</span><span className="pl-[0.28em] font-sans text-sm font-medium uppercase tracking-[0.3em] text-white">{branding.name}</span></div>
          <span className="pl-[0.24em] text-[10px] font-medium uppercase tracking-[0.32em] text-white/75">{translate(branding.tagline)}</span>
        </motion.div>
        <div className="hero-copy-stack">
          <motion.h1 initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.85, delay: 0.24, ease: 'easeOut' }} className="hero-title max-w-5xl font-serif text-5xl font-semibold uppercase tracking-[0.015em] drop-shadow-[0_2px_32px_rgba(0,0,0,.45)] sm:text-6xl md:text-7xl lg:text-8xl">
            {copy.title}
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.42, ease: 'easeOut' }} className="hero-description max-w-2xl font-serif text-base italic leading-relaxed text-white/90 drop-shadow-[0_1px_18px_rgba(0,0,0,.55)] md:text-lg">{copy.description}</motion.p>
        </div>
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.58, ease: 'easeOut' }} className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <a href={localizePath("/categories")} className="hero-primary-cta glacier-focus inline-flex items-center rounded-full px-6 py-3.5 text-sm font-semibold text-[#111628] transition duration-200 hover:-translate-y-0.5">{copy.buttonText || 'Explore categories'}</a>
          <a href={localizePath('/ai-discovery')} className="hero-secondary-cta glacier-focus inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-sm font-semibold text-white transition duration-200 hover:-translate-y-0.5">
            <svg width="18" height="18" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M8 3c16 5 0 21 16 26M24 3C8 8 24 24 8 29" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M10 7h12M9 14h14M9 21h14M10 27h12" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity=".55" />
            </svg>
            <span>{translate('AI Discovery')}</span>
          </a>
        </motion.div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.82 }} className="mt-12 text-[10px] font-medium uppercase tracking-[0.22em] text-white/65">{copy.supportingText || 'A little less scrolling. A lot more discovering.'}</motion.p>
      </div>
    </section>
  )
}
