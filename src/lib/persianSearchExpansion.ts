/**
 * Small, conservative Persian equivalence groups for movie-dialogue search.
 * These are supplementary query hints, never replacements for the visitor's words.
 * Add only close lexical equivalents; broad thematic associations belong to embeddings.
 */
const PERSIAN_EQUIVALENCE_GROUPS: readonly (readonly string[])[] = [
  ['شعبده بازی', 'تردستی', 'چشم بندی'],
  ['مخفی شدن', 'پنهان شدن', 'قایم شدن'],
  ['فرار کردن', 'گریختن'],
  ['تعقیب کردن', 'دنبال کردن', 'ردیابی کردن'],
  ['دزدیدن', 'ربودن', 'سرقت کردن'],
  ['عصبانی', 'خشمگین'],
  ['ترسیدن', 'وحشت کردن', 'هراسیدن'],
  ['دروغ گفتن', 'دروغگویی'],
]

export type PersianSearchExpansion = {
  synonymQueryText: string
  synonymEmbeddingText: string
  matchedGroups: string[][]
}

export function normalizePersianSearchPhrase(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/[ـًٌٍَُِّْٰ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('fa')
}

export function expandPersianSearchQuery(query: string): PersianSearchExpansion | null {
  // Search language is detected from the query itself, not the website locale.
  // Pure English searches never receive Persian synonym expansion.
  if (!/[\u0600-\u06ff]/u.test(query)) return null

  const normalizedQuery = normalizePersianSearchPhrase(query)
  if (!normalizedQuery) return null

  const matchedGroups = PERSIAN_EQUIVALENCE_GROUPS
    .filter((group) => group.some((phrase) => normalizedQuery.includes(normalizePersianSearchPhrase(phrase))))
    .map((group) => [...group])

  if (matchedGroups.length === 0) return null

  const queryPhrases = new Set(normalizedQuery.split(' '))
  const synonyms = [...new Set(matchedGroups.flat()
    .filter((phrase) => !normalizedQuery.includes(normalizePersianSearchPhrase(phrase)))
    .filter((phrase) => {
      const normalized = normalizePersianSearchPhrase(phrase)
      // Do not add a one-word alias already present as a token in the query.
      return normalized.includes(' ') || !queryPhrases.has(normalized)
    })
    .map((phrase) => phrase.trim()))]

  // A matched group always contributes at least one synonym. Keep the text
  // separate so SQL can score it below the original query.
  const synonymQueryText = synonyms.join(' OR ')
  const synonymEmbeddingText = synonyms.join('، ')
  return synonymQueryText
    ? { synonymQueryText, synonymEmbeddingText, matchedGroups }
    : null
}
