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

test('favorites outweigh recently explored titles and duplicate recent entries are not double-counted', () => {
  const favorite = item('favorite', {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
    story_tags: ['Time travel'],
  })
  const recent = item('recent', {
    genre_tags: ['Romance'],
    theme_tags: ['Family'],
    story_tags: ['Coming of age'],
  })
  const favoriteMatch = item('favorite-match', {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
    story_tags: ['Time travel'],
  })
  const recentMatch = item('recent-match', {
    genre_tags: ['Romance'],
    theme_tags: ['Family'],
    story_tags: ['Coming of age'],
  })

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [favorite, recent],
    catalogue: [favorite, recent, favoriteMatch, recentMatch],
  })

  assert.equal(result.favoriteCount, 1)
  assert.equal(result.recentOnlyCount, 1)
  assert.equal(result.recommendations[0]?.titleId, 'favorite-match')
  assert.ok(result.recommendations.every((entry) => entry.titleId !== 'recent-match'))
})

test('does not recommend a title based on only one broad signal category', () => {
  const favorite = item('favorite', {
    genre_tags: ['Drama', 'Mystery'],
    theme_tags: ['Identity'],
    story_tags: ['Investigation'],
  })
  const genreOnly = item('genre-only', { genre_tags: ['Drama', 'Mystery'] })

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [],
    catalogue: [favorite, genreOnly],
  })

  assert.deepEqual(result.recommendations, [])
})

test('rare overlapping traits rank above catalogue-wide generic traits', () => {
  const favorite = item('favorite', {
    genre_tags: ['Drama', 'Science Fiction'],
    theme_tags: ['Friendship', 'Identity'],
  })
  const genericMatch = item('generic-match', {
    genre_tags: ['Drama'],
    theme_tags: ['Friendship'],
  })
  const specificMatch = item('specific-match', {
    genre_tags: ['Science Fiction'],
    theme_tags: ['Identity'],
  })
  const genericCatalogueItems = Array.from({ length: 8 }, (_, index) => item('generic-' + index, {
    genre_tags: ['Drama'],
    theme_tags: ['Friendship'],
  }))

  const result = buildMovieTaste({
    favorites: [favorite],
    recent: [],
    catalogue: [favorite, genericMatch, specificMatch, ...genericCatalogueItems],
  })

  assert.equal(result.recommendations[0]?.titleId, 'specific-match')
})

test('a profile built only from recent views is clearly marked as an early signal', () => {
  const recent = item('recent', {
    genre_tags: ['Animation'],
    theme_tags: ['Friendship'],
    story_tags: ['Journey'],
  })
  const candidate = item('candidate', {
    genre_tags: ['Animation'],
    theme_tags: ['Friendship'],
    story_tags: ['Journey'],
  })

  const result = buildMovieTaste({
    favorites: [],
    recent: [recent],
    catalogue: [recent, candidate],
  })

  assert.equal(result.recommendations[0]?.confidence, 'early')
  assert.equal(result.recentOnlyCount, 1)
})
