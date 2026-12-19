import type { CatalogTitle } from '../lib/catalog'
import { getCurrentLocale } from '../lib/i18n'

type Props = { title: Pick<CatalogTitle, 'title' | 'persianTitle' | 'persianDisplayMode'>; className?: string }

export default function LocalizedTitle({ title, className }: Props) {
  if (getCurrentLocale() !== 'fa' || !title.persianTitle?.trim()) {
    return <bdi dir="ltr" className={className}>{title.title}</bdi>
  }
  if (title.persianDisplayMode === 'original_and_persian') {
    return <span className={className}><bdi dir="ltr">{title.title}</bdi><span aria-hidden="true"> - </span><bdi dir="rtl">{title.persianTitle}</bdi></span>
  }
  return <bdi dir="rtl" className={className}>{title.persianTitle}</bdi>
}
