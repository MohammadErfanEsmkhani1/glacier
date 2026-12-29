import { getCurrentLocale } from '../lib/i18n'

type Props = {
  placement: string
  variant?: 'banner' | 'rail'
}

export default function AdSlot({ placement, variant = 'banner' }: Props) {
  const label = getCurrentLocale() === 'fa' ? 'تبلیغات' : 'Advertisement'

  return (
    <aside
      aria-label={label}
      data-ad-slot={placement}
      className={variant === 'rail' ? "px-2 py-2" : "px-4 py-2 sm:px-6 sm:py-3"}
    >
      <div className={variant === 'rail' ? "mx-auto w-full max-w-[160px] pt-36" : "mx-auto max-w-[970px]"}>
        <div className={`relative ${variant === 'rail' ? "min-h-[300px] w-full" : "min-h-[64px] sm:min-h-[90px]"} rounded-xl border border-[var(--line)]/70 bg-[var(--surface)]/35`}>
          <span className="absolute right-3 top-2 text-[8px] font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            {label}
          </span>
        </div>
      </div>
    </aside>
  )
}
