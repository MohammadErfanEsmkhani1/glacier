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

export type MovieTasteSignalDiagnostic = {
  field: SignalField
  label: string
  tag: string
  favoriteTitleIds: string[]
  recentTitleIds: string[]
  documentFrequency: number
  inverseDocumentFrequency: number
  fieldWeight: number
  affinity: number
  finalWeight: number
}

export type MovieTasteCandidateDiagnostic = {
  titleId: string
  status:
    | 'recommended'
    | 'qualified_not_selected'
    | 'already_saved'
    | 'no_candidate_signals'
    | 'no_profile_overlap'
    | 'insufficient_independent_matches'
    | 'no_favorite_support'
  reason: string
  candidateSignalCount: number
  candidateSignals: Array<{ field: SignalField; tag: string }>
  matchedSignals: Array<{
    field: SignalField
    tag: string
    contribution: number
    favoriteTitleIds: string[]
    recentTitleIds: string[]
  }>
  matchedFields: SignalField[]
  independentMatchCount: number
  supportingFavorites: number
  supportingRecent: number
  candidateCoverage: number
  profileCoverage: number
  breadth: number
  repeatSupport: number
  score: number
}

export type MovieTasteDiagnostics = {
  catalogueCount: number
  catalogueWithSignals: number
  uniqueFavoriteCount: number
  recentOnlyCount: number
  profileSignalCount: number
  profileSignals: MovieTasteSignalDiagnostic[]
  candidateEvaluations: MovieTasteCandidateDiagnostic[]
}

export type MovieTasteResult = {
  groups: MovieTasteGroup[]
  recommendations: MovieTasteRecommendation[]
  favoriteCount: number
  recentOnlyCount: number
  diagnostics: MovieTasteDiagnostics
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

const INDEPENDENT_SIGNAL_GROUPS: Record<string, string> = {
  'genre_tags:comedy': 'tone:funny',
  'mood_tags:funny': 'tone:funny',
  'genre_tags:horror': 'tone:scary',
  'mood_tags:scary': 'tone:scary',
  'genre_tags:thriller': 'tone:suspenseful',
  'mood_tags:suspenseful': 'tone:suspenseful',
  'genre_tags:romance': 'relationship:love',
  'mood_tags:romantic': 'relationship:love',
  'theme_tags:love': 'relationship:love',
  'genre_tags:family': 'theme:family',
  'theme_tags:family': 'theme:family',
  'genre_tags:animation': 'visual:animated',
  'visual_tags:animated': 'visual:animated',
  'genre_tags:mystery': 'plot:mystery',
  'story_tags:mystery': 'plot:mystery',
}

function independentSignalGroup(field: SignalField, tag: string) {
  const key = signalKey(field, tag)
  return INDEPENDENT_SIGNAL_GROUPS[key] ?? key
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

function emptyCandidateDiagnostic(
  candidate: MovieTasteItem,
  status: MovieTasteCandidateDiagnostic['status'],
  reason: string,
  candidateSignals: Array<{ field: SignalField; tag: string }>,
): MovieTasteCandidateDiagnostic {
  return {
    titleId: candidate.id,
    status,
    reason,
    candidateSignalCount: candidateSignals.length,
    candidateSignals,
    matchedSignals: [],
    matchedFields: [],
    independentMatchCount: 0,
    supportingFavorites: 0,
    supportingRecent: 0,
    candidateCoverage: 0,
    profileCoverage: 0,
    breadth: 0,
    repeatSupport: 0,
    score: 0,
  }
}

/**
 * Builds a private, local taste profile from the signed-in user's lists.
 * Favorites are explicit positive feedback; recently opened titles are only
 * weak interest signals because opening a detail page does not prove a title
 * was enjoyed.
 *
 * diagnostics is a transparent trace of the same calculations used to create
 * the visible DNA profile and recommendations. It contains no account ID.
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
    const frequency = documentFrequency.get(signalKey(field, evidence.tag)) ?? 0
    const idf = inverseDocumentFrequency(documentCount, frequency)
    const fieldWeight = SIGNAL_FIELDS.find((entry) => entry.key === field)?.weight ?? 1
    return fieldWeight * idf * Math.log1p(affinity)
  }

  const profileSignals: MovieTasteSignalDiagnostic[] = [...evidenceBySignal.entries()].flatMap(([key, evidence]) => {
    const field = SIGNAL_FIELDS.find((entry) => key.startsWith(entry.key + ':'))
    if (!field) return []
    const frequency = documentFrequency.get(key) ?? 0
    const affinity = evidence.favoriteTitleIds.size + evidence.recentTitleIds.size * 0.18
    return [{
      field: field.key,
      label: field.label,
      tag: evidence.tag,
      favoriteTitleIds: [...evidence.favoriteTitleIds],
      recentTitleIds: [...evidence.recentTitleIds],
      documentFrequency: frequency,
      inverseDocumentFrequency: inverseDocumentFrequency(documentCount, frequency),
      fieldWeight: field.weight,
      affinity,
      finalWeight: evidenceWeight(field.key, evidence),
    }]
  }).sort((a, b) => b.finalWeight - a.finalWeight)

  const groups = SIGNAL_FIELDS.map((field) => {
    const tags = profileSignals
      .filter((signal) => signal.field === field.key)
      .slice(0, 4)
      .map((signal) => ({
        tag: signal.tag,
        supportCount: signal.favoriteTitleIds.length + signal.recentTitleIds.length,
        favoriteSupport: signal.favoriteTitleIds.length,
        recentSupport: signal.recentTitleIds.length,
      }))

    return { key: field.key, label: field.label, tags }
  }).filter((group) => group.tags.length > 0)

  const profileWeightByGroup = new Map<string, number>()
  for (const signal of profileSignals) {
    const group = independentSignalGroup(signal.field, signal.tag)
    profileWeightByGroup.set(group, Math.max(profileWeightByGroup.get(group) ?? 0, signal.finalWeight))
  }
  const totalProfileWeight = [...profileWeightByGroup.values()].reduce((total, weight) => total + weight, 0)
  const ownedIds = new Set([...favoriteIds, ...recentOnlyItems.map((item) => item.id)])

  const candidateEvaluations: MovieTasteCandidateDiagnostic[] = catalogueItems.map((candidate) => {
    const candidateSignals = SIGNAL_FIELDS.flatMap((field) =>
      uniqueTags(candidate.signals[field.key] ?? []).map((tag) => ({ field: field.key, tag })),
    )

    if (ownedIds.has(candidate.id)) {
      return emptyCandidateDiagnostic(candidate, 'already_saved', 'This title is already in your favorites or recent list, so it is not suggested again.', candidateSignals)
    }
    if (!candidateSignals.length) {
      return emptyCandidateDiagnostic(candidate, 'no_candidate_signals', 'No genre or descriptive DNA signals were extracted for this catalogue title.', candidateSignals)
    }

    const matches: MovieTasteCandidateDiagnostic['matchedSignals'] = []
    const candidateWeightByGroup = new Map<string, number>()

    for (const field of SIGNAL_FIELDS) {
      for (const tag of uniqueTags(candidate.signals[field.key] ?? [])) {
        const key = signalKey(field.key, tag)
        const group = independentSignalGroup(field.key, tag)
        const idf = inverseDocumentFrequency(documentCount, documentFrequency.get(key) ?? 0)
        const signalWeight = field.weight * idf
        candidateWeightByGroup.set(group, Math.max(candidateWeightByGroup.get(group) ?? 0, signalWeight))

        const evidence = evidenceBySignal.get(key)
        if (!evidence) continue
        matches.push({
          field: field.key,
          tag: evidence.tag,
          contribution: evidenceWeight(field.key, evidence),
          favoriteTitleIds: [...evidence.favoriteTitleIds],
          recentTitleIds: [...evidence.recentTitleIds],
        })
      }
    }

    const matchedFields = [...new Set(matches.map((match) => match.field))]
    const matchedWeightByGroup = new Map<string, number>()
    for (const match of matches) {
      const group = independentSignalGroup(match.field, match.tag)
      const groupWeight = profileWeightByGroup.get(group) ?? match.contribution
      matchedWeightByGroup.set(group, Math.max(matchedWeightByGroup.get(group) ?? 0, groupWeight))
    }
    const independentMatchCount = matchedWeightByGroup.size
    const supportingFavoriteIds = new Set(matches.flatMap((match) => match.favoriteTitleIds))
    const supportingRecentIds = new Set(matches.flatMap((match) => match.recentTitleIds))
    const candidateWeight = [...candidateWeightByGroup.values()].reduce((total, weight) => total + weight, 0)
    const matchedWeight = [...matchedWeightByGroup.values()].reduce((total, weight) => total + weight, 0)
    const candidateCoverage = candidateWeight > 0 ? Math.min(1, matchedWeight / candidateWeight) : 0
    const profileCoverage = totalProfileWeight > 0 ? Math.min(1, matchedWeight / totalProfileWeight) : 0
    const breadth = Math.min(independentMatchCount / 4, 1)
    const repeatSupport = Math.min(supportingFavoriteIds.size / 3, 1)
    const score = candidateCoverage * 0.45
      + profileCoverage * 0.2
      + breadth * 0.25
      + repeatSupport * 0.1

    let status: MovieTasteCandidateDiagnostic['status'] = 'recommended'
    let reason = 'Matches at least two independent DNA categories and has support from your favorites.'

    const recentGenreDiscovery = supportingFavoriteIds.size === 0
      && matchedFields.length === 1
      && matchedFields[0] === 'genre_tags'
      && independentMatchCount >= 2
      && supportingRecentIds.size >= 2

    if (!matches.length) {
      status = 'no_profile_overlap'
      reason = 'None of this title’s extracted signals appears in your personal taste profile.'
    } else if (matches.length < 2 || independentMatchCount < 2 || (matchedFields.length < 2 && !recentGenreDiscovery)) {
      status = 'insufficient_independent_matches'
      reason = 'It does not share at least two genuinely distinct signals across two DNA categories. The exception is a cautious early discovery based on multiple distinct genres supported by at least two recent titles.'
    } else if (favoriteItems.length > 0 && supportingFavoriteIds.size === 0 && !recentGenreDiscovery) {
      status = 'no_favorite_support'
      reason = 'Its matches come only from recently explored titles, and they do not yet provide enough independent evidence for an early discovery.'
    } else if (recentGenreDiscovery) {
      reason = 'Early discovery: multiple distinct genres match at least two recently explored titles. Your favorites do not confirm this match yet, so confidence is intentionally lower.'
    }

    return {
      titleId: candidate.id,
      status,
      reason,
      candidateSignalCount: candidateSignals.length,
      candidateSignals,
      matchedSignals: matches,
      matchedFields,
      independentMatchCount,
      supportingFavorites: supportingFavoriteIds.size,
      supportingRecent: supportingRecentIds.size,
      candidateCoverage,
      profileCoverage,
      breadth,
      repeatSupport,
      score,
    }
  })

  const qualifiedCandidates = candidateEvaluations
    .filter((candidate) => candidate.status === 'recommended')
    .sort((a, b) => b.score - a.score || b.supportingFavorites - a.supportingFavorites)
  const selectedCandidates = qualifiedCandidates.slice(0, Math.max(0, limit))
  const selectedCandidateIds = new Set(selectedCandidates.map((candidate) => candidate.titleId))

  for (const candidate of candidateEvaluations) {
    if (candidate.status === 'recommended' && !selectedCandidateIds.has(candidate.titleId)) {
      candidate.status = 'qualified_not_selected'
      candidate.reason = 'This title passes the DNA matching rules, but it ranks below the top ' + Math.max(0, limit) + ' suggestions currently displayed.'
    }
  }

  const recommendations: MovieTasteRecommendation[] = selectedCandidates.map((candidate) => {
    const supportingFavorites = candidate.supportingFavorites
    const confidence: MovieTasteRecommendation['confidence'] = supportingFavorites === 0 || favoriteItems.length === 0
      ? 'early'
      : supportingFavorites >= 2 && candidate.matchedFields.length >= 3
        ? 'strong'
        : 'good'
    const sharedTags = [...candidate.matchedSignals]
      .sort((a, b) => b.contribution - a.contribution)
      .filter((match, index, list) => list.findIndex((entry) => normalizeTag(entry.tag) === normalizeTag(match.tag)) === index)
      .slice(0, 3)
      .map((match) => match.tag)

    return {
      titleId: candidate.titleId,
      score: candidate.score,
      sharedTags,
      matchedFields: candidate.matchedFields,
      supportingFavorites: candidate.supportingFavorites,
      supportingRecent: candidate.supportingRecent,
      confidence,
    }
  })

  return {
    groups,
    recommendations,
    favoriteCount: favoriteItems.length,
    recentOnlyCount: recentOnlyItems.length,
    diagnostics: {
      catalogueCount: catalogueItems.length,
      catalogueWithSignals: catalogueItems.filter((item) =>
        SIGNAL_FIELDS.some((field) => uniqueTags(item.signals[field.key] ?? []).length > 0),
      ).length,
      uniqueFavoriteCount: favoriteItems.length,
      recentOnlyCount: recentOnlyItems.length,
      profileSignalCount: profileSignals.length,
      profileSignals,
      candidateEvaluations: candidateEvaluations.sort((a, b) => {
        const order: MovieTasteCandidateDiagnostic['status'][] = ['recommended', 'qualified_not_selected', 'already_saved', 'insufficient_independent_matches', 'no_profile_overlap', 'no_favorite_support', 'no_candidate_signals']
        if (order.indexOf(a.status) !== order.indexOf(b.status)) return order.indexOf(a.status) - order.indexOf(b.status)
        return b.score - a.score
      }),
    },
  }
}
