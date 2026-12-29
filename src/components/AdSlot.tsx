import { getCurrentLocale } from '../lib/i18n'

type Props = {
  placement: string
}

export default function AdSlot({ placement }: Props) {
  const label = getCurrentLocale() === 'fa' ? 'تبلیغات' : 'Advertisement'

  return (
    <aside
      aria-label={label}
      data-ad-slot={placement}
      className="px-4 py-2 sm:px-6 sm:py-3"
    >
      <div className="mx-auto max-w-[970px]">
        <div className="relative min-h-[64px] rounded-xl border border-[var(--line)]/70 bg-[var(--surface)]/35 sm:min-h-[90px]">
          <span className="absolute right-3 top-2 text-[8px] font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            {label}
          </span>
        </div>
      </div>
    </aside>
  )
}
