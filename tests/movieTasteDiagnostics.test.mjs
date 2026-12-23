import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMovieTaste } from '../src/lib/movieTaste.ts'

const emptySignals = () => ({
  genre_tags: [],
  mood_tags: [],
  theme_tags: [],
  emotional_tags: [],
  story_tags: [],
  visual_tags: [],
  setting_tags: [],
  character_tags: [],
})

function item(id, overrides = {}) {
  return { id, signals: { ...emptySignals(), ...overrides } }
}

test('diagnostics explain every candidate outcome with source evidence and score components', () => {
  const favorite = item('favorite-source', {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
    story_tags: ['Time travel'],
  })
  const recent = item('recent-source', {
    mood_tags: ['Scary'],
    setting_tags: ['Prison'],
  })
  const qualifies = item('candidate-qualifies', {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
  })
  const alreadySaved = item('candidate-saved', { genre_tags: ['Science Fiction'], theme_tags: ['Identity'] })
  const oneCategory = item('candidate-one-category', { genre_tags: ['Science Fiction'] })
  const noOverlap = item('candidate-no-overlap', { genre_tags: ['Romance'], theme_tags: ['Family'] })
  const noSignals = item('candidate-no-signals')
  const recentOnly = item('candidate-recent-only', { mood_tags: ['Scary'], setting_tags: ['Prison'] })

  const result = buildMovieTaste({
    favorites: [favorite, alreadySaved],
    recent: [favorite, recent],
    catalogue: [favorite, recent, qualifies, alreadySaved, oneCategory, noOverlap, noSignals, recentOnly],
    limit: 6,
  })
  const byId = new Map(result.diagnostics.candidateEvaluations.map((entry) => [entry.titleId, entry]))

  assert.equal(byId.get('candidate-qualifies')?.status, 'recommended')
  assert.equal(byId.get('candidate-saved')?.status, 'already_saved')
  assert.equal(byId.get('candidate-one-category')?.status, 'insufficient_independent_matches')
  assert.equal(byId.get('candidate-no-overlap')?.status, 'no_profile_overlap')
  assert.equal(byId.get('candidate-no-signals')?.status, 'no_candidate_signals')
  assert.equal(byId.get('candidate-recent-only')?.status, 'no_favorite_support')
  assert.ok(byId.get('candidate-qualifies')?.matchedSignals.some((signal) => signal.favoriteTitleIds.includes('favorite-source')))
  assert.ok(byId.get('candidate-recent-only')?.matchedSignals.every((signal) => signal.recentTitleIds.includes('recent-source')))
  assert.ok((byId.get('candidate-qualifies')?.candidateCoverage ?? 0) > 0)
  assert.ok((byId.get('candidate-qualifies')?.profileCoverage ?? 0) > 0)
})

test('diagnostics expose catalogue rarity, affinity, and the final signal weight', () => {
  const favorite = item('favorite', { theme_tags: ['Rare theme', 'Common genre'] })
  const otherOne = item('other-one', { theme_tags: ['Common genre'] })
  const otherTwo = item('other-two', { theme_tags: ['Common genre'] })

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [],
    catalogue: [favorite, otherOne, otherTwo],
  })
  const rare = result.diagnostics.profileSignals.find((signal) => signal.tag === 'Rare theme')
  const common = result.diagnostics.profileSignals.find((signal) => signal.tag === 'Common genre')

  assert.equal(rare?.documentFrequency, 1)
  assert.equal(common?.documentFrequency, 3)
  assert.ok((rare?.inverseDocumentFrequency ?? 0) > (common?.inverseDocumentFrequency ?? 0))
  assert.equal(rare?.favoriteTitleIds[0], 'favorite')
  assert.equal(rare?.affinity, 1)
  assert.ok((rare?.finalWeight ?? 0) > 0)
})

test('diagnostics distinguish qualifying titles ranked outside the visible recommendation limit', () => {
  const favorite = item('favorite', {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
    story_tags: ['Time travel'],
  })
  const candidates = Array.from({ length: 8 }, (_, index) => item('candidate-' + index, {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
    story_tags: ['Time travel'],
  }))

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [],
    catalogue: [favorite, ...candidates],
    limit: 3,
  })
  const statuses = result.diagnostics.candidateEvaluations.filter((entry) => entry.status === 'recommended' || entry.status === 'qualified_not_selected')

  assert.equal(result.recommendations.length, 3)
  assert.equal(statuses.filter((entry) => entry.status === 'recommended').length, 3)
  assert.equal(statuses.filter((entry) => entry.status === 'qualified_not_selected').length, 5)
})


test('does not count equivalent genre and mood tags as independent recommendation evidence', () => {
  const favorite = item('comedy-favorite', {
    genre_tags: ['Comedy'],
    mood_tags: ['Funny'],
  })
  const candidate = item('comedy-candidate', {
    genre_tags: ['Comedy'],
    mood_tags: ['Funny'],
  })

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [],
    catalogue: [favorite, candidate],
  })
  const evaluation = result.diagnostics.candidateEvaluations.find((entry) => entry.titleId === 'comedy-candidate')

  assert.equal(evaluation?.matchedFields.length, 2)
  assert.equal(evaluation?.independentMatchCount, 1)
  assert.equal(evaluation?.status, 'insufficient_independent_matches')
})


test('collapses matching family and romance labels across categories into single evidence groups', () => {
  const cases = [
    {
      id: 'family',
      signals: { genre_tags: ['Family'], theme_tags: ['Family'] },
    },
    {
      id: 'romance',
      signals: { genre_tags: ['Romance'], mood_tags: ['Romantic'], theme_tags: ['Love'] },
    },
  ]

  for (const candidateCase of cases) {
    const favorite = item(candidateCase.id + '-favorite', candidateCase.signals)
    const candidate = item(candidateCase.id + '-candidate', candidateCase.signals)
    const result = buildMovieTaste({
      favorites: [favorite],
      recent: [],
      catalogue: [favorite, candidate],
    })
    const evaluation = result.diagnostics.candidateEvaluations.find(
      (entry) => entry.titleId === candidate.id,
    )

    assert.ok(
      (evaluation?.matchedFields.length ?? 0) >= 2,
      candidateCase.id + ': ' + JSON.stringify({
        status: evaluation?.status,
        candidateSignals: evaluation?.candidateSignals,
        matchedSignals: evaluation?.matchedSignals,
        matchedFields: evaluation?.matchedFields,
      }),
    )
    assert.equal(evaluation?.independentMatchCount, 1, candidateCase.id)
    assert.equal(evaluation?.status, 'insufficient_independent_matches', candidateCase.id)
  }
})


test('allows an early discovery when multiple distinct genres are supported by multiple recent titles', () => {
  const favorite = item('favorite-action', {
    genre_tags: ['Action'],
    mood_tags: ['Funny'],
  })
  const recentDrama = item('recent-drama', {
    genre_tags: ['Drama'],
  })
  const recentCrime = item('recent-crime', {
    genre_tags: ['Crime'],
  })
  const crimeDramaCandidate = item('crime-drama-candidate', {
    genre_tags: ['Crime', 'Drama'],
  })

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [recentDrama, recentCrime],
    catalogue: [favorite, recentDrama, recentCrime, crimeDramaCandidate],
  })
  const evaluation = result.diagnostics.candidateEvaluations.find(
    (entry) => entry.titleId === 'crime-drama-candidate',
  )
  const recommendation = result.recommendations.find(
    (entry) => entry.titleId === 'crime-drama-candidate',
  )

  assert.equal(evaluation?.status, 'recommended')
  assert.equal(evaluation?.independentMatchCount, 2)
  assert.equal(evaluation?.matchedFields.length, 1)
  assert.equal(evaluation?.supportingFavorites, 0)
  assert.equal(evaluation?.supportingRecent, 2)
  assert.equal(recommendation?.confidence, 'early')
})

test('does not make an early genre discovery from only one recent title', () => {
  const favorite = item('favorite-action', { genre_tags: ['Action'] })
  const recent = item('recent-crime-drama', { genre_tags: ['Crime', 'Drama'] })
  const candidate = item('crime-drama-candidate', { genre_tags: ['Crime', 'Drama'] })

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [recent],
    catalogue: [favorite, recent, candidate],
  })
  const evaluation = result.diagnostics.candidateEvaluations.find(
    (entry) => entry.titleId === 'crime-drama-candidate',
  )

  assert.equal(evaluation?.status, 'insufficient_independent_matches')
  assert.equal(result.recommendations.some((entry) => entry.titleId === 'crime-drama-candidate'), false)
})
