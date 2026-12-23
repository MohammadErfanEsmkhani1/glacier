import type { MovieDnaSignals } from './movieDnaSignals'

type SignalField = keyof MovieDnaSignals

export type MovieTasteItem = {
  id: string
  signals: MovieDnaSignals
}

export type MovieTasteTag = {
  tag: string
  supportCount: number
  favoriteSupport: number
  recentSupport: number
}

export type MovieTasteGroup = {
  key: SignalField
  label: string
  tags: MovieTasteTag[]
}

export type MovieTasteRecommendation = {
  titleId: string
  score: number
  sharedTags: string[]
  matchedFields: string[]
  supportingFavorites: number
  supportingRecent: number
  confidence: 'strong' | 'good' | 'early'
}

export type MovieTasteResult = {
  groups: MovieTasteGroup[]
  recommendations: MovieTasteRecommendation[]
  favoriteCount: number
  recentOnlyCount: number
}

const SIGNAL_FIELDS: Array<{ key: SignalField; label: string; weight: number }> = [
  { key: 'genre_tags', label: 'Genres', weight: 1.45 },
  { key: 'theme_tags', label: 'Themes', weight: 1.3 },
  { key: 'story_tags', label: 'Story patterns', weight: 1.25 },
  { key: 'mood_tags', label: 'Moods', weight: 1 },
  { key: 'emotional_tags', label: 'Emotional impact', weight: 0.85 },
  { key: 'setting_tags', label: 'Settings', weight: 0.75 },
  { key: 'character_tags', label: 'Character patterns', weight: 0.7 },
  { key: 'visual_tags', label: 'Visual identity', weight: 0.55 },
]

type TagEvidence = {
  tag: string
  favoriteTitleIds: Set<string>
  recentTitleIds: Set<string>
}

function normalizeTag(tag: string) {
  return tag
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function signalKey(field: SignalField, tag: string) {
  return field + ':' + normalizeTag(tag)
}

function uniqueItems(items: MovieTasteItem[]) {
  return [...new Map(items.filter((item) => item?.id).map((item) => [item.id, item])).values()]
}

function uniqueTags(tags: string[]) {
  const seen = new Set<string>()
  return tags.filter((tag) => {
    const key = normalizeTag(tag)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function inverseDocumentFrequency(documentCount: number, frequency: number) {
  return Math.log(1 + (documentCount + 1) / (frequency + 1))
}

/**
 * Builds a private, local taste profile from the signed-in user's lists.
 * Favorites are explicit positive feedback; recently opened titles are only
 * weak interest signals because opening a detail page does not prove a title
 * was enjoyed.
 */
export function buildMovieTaste({
  favorites,
  recent,
  catalogue,
  limit = 6,
}: {
  favorites: MovieTasteItem[]
  recent: MovieTasteItem[]
  catalogue: MovieTasteItem[]
  limit?: number
}): MovieTasteResult {
  const favoriteItems = uniqueItems(favorites)
  const favoriteIds = new Set(favoriteItems.map((item) => item.id))
  const recentOnlyItems = uniqueItems(recent).filter((item) => !favoriteIds.has(item.id))
  const catalogueItems = uniqueItems([...catalogue, ...favoriteItems, ...recentOnlyItems])
  const documentCount = Math.max(catalogueItems.length, 1)

  const evidenceBySignal = new Map<string, TagEvidence>()
  const documentFrequency = new Map<string, number>()

  const collectDocumentFrequency = (item: MovieTasteItem) => {
    for (const field of SIGNAL_FIELDS) {
      for (const tag of uniqueTags(item.signals[field.key] ?? [])) {
        const key = signalKey(field.key, tag)
        documentFrequency.set(key, (documentFrequency.get(key) ?? 0) + 1)
      }
    }
  }

  catalogueItems.forEach(collectDocumentFrequency)

  const addUserEvidence = (item: MovieTasteItem, source: 'favorite' | 'recent') => {
    for (const field of SIGNAL_FIELDS) {
      for (const tag of uniqueTags(item.signals[field.key] ?? [])) {
        const key = signalKey(field.key, tag)
        let evidence = evidenceBySignal.get(key)
        if (!evidence) {
          evidence = { tag, favoriteTitleIds: new Set<string>(), recentTitleIds: new Set<string>() }
          evidenceBySignal.set(key, evidence)
        }
        if (source === 'favorite') evidence.favoriteTitleIds.add(item.id)
        else evidence.recentTitleIds.add(item.id)
      }
    }
  }

  favoriteItems.forEach((item) => addUserEvidence(item, 'favorite'))
  recentOnlyItems.forEach((item) => addUserEvidence(item, 'recent'))

  const evidenceWeight = (field: SignalField, evidence: TagEvidence) => {
    const affinity = evidence.favoriteTitleIds.size + evidence.recentTitleIds.size * 0.18
    const idf = inverseDocumentFrequency(
      documentCount,
      documentFrequency.get(signalKey(field, evidence.tag)) ?? 0,
    )
    return (SIGNAL_FIELDS.find((entry) => entry.key === field)?.weight ?? 1) * idf * Math.log1p(affinity)
  }

  const groups = SIGNAL_FIELDS.map((field) => {
    const tags = [...evidenceBySignal.entries()]
      .filter(([key]) => key.startsWith(field.key + ':'))
      .map(([, evidence]) => ({
        tag: evidence.tag,
        supportCount: evidence.favoriteTitleIds.size + evidence.recentTitleIds.size,
        favoriteSupport: evidence.favoriteTitleIds.size,
        recentSupport: evidence.recentTitleIds.size,
        strength: evidenceWeight(field.key, evidence),
      }))
      .sort((a, b) => b.strength - a.strength || b.supportCount - a.supportCount)
      .slice(0, 4)
      .map(({ tag, supportCount, favoriteSupport, recentSupport }) => ({
        tag,
        supportCount,
        favoriteSupport,
        recentSupport,
      }))

    return { key: field.key, label: field.label, tags }
  }).filter((group) => group.tags.length > 0)

  const totalProfileWeight = [...evidenceBySignal.entries()].reduce((total, [key, evidence]) => {
    const field = SIGNAL_FIELDS.find((entry) => key.startsWith(entry.key + ':'))
    return total + (field ? evidenceWeight(field.key, evidence) : 0)
  }, 0)

  const ownedIds = new Set([...favoriteIds, ...recentOnlyItems.map((item) => item.id)])
  const recommendations = catalogueItems.flatMap((candidate) => {
    if (ownedIds.has(candidate.id)) return []

    const matches: Array<{
      tag: string
      field: SignalField
      contribution: number
      favoriteTitleIds: Set<string>
      recentTitleIds: Set<string>
    }> = []
    let candidateWeight = 0

    for (const field of SIGNAL_FIELDS) {
      for (const tag of uniqueTags(candidate.signals[field.key] ?? [])) {
        const key = signalKey(field.key, tag)
        const idf = inverseDocumentFrequency(documentCount, documentFrequency.get(key) ?? 0)
        candidateWeight += field.weight * idf

        const evidence = evidenceBySignal.get(key)
        if (!evidence) continue
        matches.push({
          tag: evidence.tag,
          field: field.key,
          contribution: evidenceWeight(field.key, evidence),
          favoriteTitleIds: evidence.favoriteTitleIds,
          recentTitleIds: evidence.recentTitleIds,
        })
      }
    }

    const matchedFields = [...new Set(matches.map((match) => match.field))]
    if (matches.length < 2 || matchedFields.length < 2) return []

    const supportingFavoriteIds = new Set(matches.flatMap((match) => [...match.favoriteTitleIds]))
    const supportingRecentIds = new Set(matches.flatMap((match) => [...match.recentTitleIds]))
    // When the user has explicitly favorited titles, a recommendation must
    // connect to at least one of those favorites, not just to a page visit.
    if (favoriteItems.length > 0 && supportingFavoriteIds.size === 0) return []

    const matchedWeight = matches.reduce((total, match) => total + match.contribution, 0)
    const candidateCoverage = candidateWeight > 0 ? Math.min(1, matchedWeight / candidateWeight) : 0
    const profileCoverage = totalProfileWeight > 0 ? Math.min(1, matchedWeight / totalProfileWeight) : 0
    const breadth = Math.min(matchedFields.length / 4, 1)
    const repeatSupport = Math.min(supportingFavoriteIds.size / 3, 1)
    const score = candidateCoverage * 0.45
      + profileCoverage * 0.2
      + breadth * 0.25
      + repeatSupport * 0.1

    const supportingFavorites = supportingFavoriteIds.size
    const supportingRecent = supportingRecentIds.size
    const confidence: MovieTasteRecommendation['confidence'] = favoriteItems.length === 0
      ? 'early'
      : supportingFavorites >= 2 && matchedFields.length >= 3
        ? 'strong'
        : 'good'

    const sharedTags = [...matches]
      .sort((a, b) => b.contribution - a.contribution)
      .filter((match, index, list) => list.findIndex((entry) => normalizeTag(entry.tag) === normalizeTag(match.tag)) === index)
      .slice(0, 3)
      .map((match) => match.tag)

    return [{
      titleId: candidate.id,
      score,
      sharedTags,
      matchedFields,
      supportingFavorites,
      supportingRecent,
      confidence,
    }]
  }).sort((a, b) => b.score - a.score || b.supportingFavorites - a.supportingFavorites)
    .slice(0, Math.max(0, limit))

  return {
    groups,
    recommendations,
    favoriteCount: favoriteItems.length,
    recentOnlyCount: recentOnlyItems.length,
  }
}
