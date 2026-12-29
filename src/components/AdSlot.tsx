import { getCurrentLocale } from '../lib/i18n'
import { useAdsEnabled } from '../lib/ads'

type Props = {
  placement: string
  variant?: 'banner' | 'rail' | 'responsive' | 'hero' | 'title-card'
}

export default function AdSlot({ placement, variant = 'banner' }: Props) {
  const adsEnabled = useAdsEnabled()
  if (!adsEnabled) return null

  const label = getCurrentLocale() === 'fa' ? 'تبلیغات' : 'Advertisement'

  return (
    <aside
      aria-label={label}
      data-ad-slot={placement}
      className={variant === 'rail' ? "px-2 py-2" : variant === 'title-card' ? "px-0 py-2 md:py-0" : "px-4 py-2 sm:px-6 sm:py-3 min-[1360px]:px-0 min-[1360px]:py-0"}
    >
      <div className={variant === 'rail' ? "mx-auto w-full max-w-[160px] pt-56" : variant === 'responsive' ? "mx-auto w-full max-w-[970px] min-[1360px]:max-w-[200px]" : variant === 'hero' ? "mx-auto w-full max-w-none" : variant === 'title-card' ? "mx-auto w-full max-w-[970px] md:max-w-[184px]" : "mx-auto max-w-[970px]"}>
        <div className={`relative ${variant === 'rail' ? "min-h-[300px] w-full" : variant === 'responsive' ? "min-h-[64px] sm:min-h-[90px] min-[1360px]:min-h-[210px] min-[1360px]:w-full" : variant === 'hero' ? "min-h-[64px] sm:min-h-[90px] min-[1280px]:min-h-[150px]" : variant === 'title-card' ? "min-h-[64px] sm:min-h-[90px] md:min-h-[220px] md:w-full" : "min-h-[64px] sm:min-h-[90px]"} rounded-xl border border-[var(--line)]/70 bg-[var(--surface)]/35`}>
          <span className="absolute right-3 top-2 text-[8px] font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            {label}
          </span>
        </div>
      </div>
    </aside>
  )
}
