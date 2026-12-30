import { getCurrentLocale } from './i18n'
import adminFa from '../locales/admin-fa'

export function translateAdminText(value: string) {
  if (getCurrentLocale() !== 'fa' || !value) return value
  const exact = adminFa[value]
  if (exact !== undefined) return exact

  // Translate known fragments in progress/status messages while preserving dynamic values.
  let output = value
  for (const [source, translated] of Object.entries(adminFa).sort((a, b) => b[0].length - a[0].length)) {
    if (source.length < 4 || !output.includes(source)) continue
    output = output.split(source).join(translated)
  }
  return output
}
