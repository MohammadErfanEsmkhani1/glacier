import type { ReactNode } from 'react'

type Props = {
  eyebrow: string
  title: string
  summary: string
  notice?: ReactNode
  children: ReactNode
}

export default function LegalPageLayout({ eyebrow, title, summary, notice, children }: Props) {
  return (
    <main className="min-h-screen px-5 pb-24 pt-32 sm:px-8">
      <article className="mx-auto max-w-4xl">
        <header className="border-b border-[var(--line)] pb-8">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[var(--accent)]">{eyebrow}</p>
          <h1 className="mt-4 font-serif text-4xl leading-tight text-[var(--text)] sm:text-5xl">{title}</h1>
          <p className="mt-5 max-w-3xl text-sm leading-7 text-[var(--muted)]">{summary}</p>
          <p className="mt-5 text-xs uppercase tracking-[0.14em] text-[var(--muted)]">Last updated: December 4, 2026</p>
        </header>
        {notice && <aside className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-5 text-sm leading-6 text-[var(--text)]">{notice}</aside>}
        <div className="legal-content mt-10 space-y-9">{children}</div>
        <div className="mt-12 flex flex-wrap items-center gap-5 border-t border-[var(--line)] pt-7 text-sm">
          <a href="/" className="font-medium text-[var(--accent)] transition hover:underline">Back to Glacier</a>
          <a href="/privacy-policy" className="text-[var(--muted)] transition hover:text-[var(--text)]">Privacy Policy</a>
          <a href="/terms-of-service" className="text-[var(--muted)] transition hover:text-[var(--text)]">Terms of Service</a>
        </div>
      </article>
    </main>
  )
}
