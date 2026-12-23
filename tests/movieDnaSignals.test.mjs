import assert from 'node:assert/strict'
import test from 'node:test'
import { filterTitleWordCollisions, inferMovieDnaSignals } from '../src/lib/movieDnaSignals.ts'

test('extracts distinct signals from catalogue synopsis text', () => {
  const signals = inferMovieDnaSignals({
    genre: 'Science Fiction, Adventure / Drama',
    short_description: 'A young detective investigates a disappearance in a quiet small town.',
    source_summary_en: 'The journey becomes a test of friendship, courage, and identity.',
  })

  assert.deepEqual(signals.genre_tags, ['Science Fiction', 'Adventure', 'Drama'])
  assert.ok(signals.character_tags.includes('Detective'))
  assert.ok(signals.story_tags.includes('Investigation'))
  assert.ok(signals.setting_tags.includes('Small town'))
  assert.ok(signals.theme_tags.includes('Friendship'))
  assert.ok(signals.theme_tags.includes('Identity'))
  assert.ok(signals.theme_tags.includes('Courage'))
})

test('recognizes story and setting alternatives in imported source summaries', () => {
  const signals = inferMovieDnaSignals({
    source_summary_en: 'A spaceship crew travels through a time loop to rescue a stranded astronaut.',
  })

  assert.ok(signals.setting_tags.includes('Outer space'))
  assert.ok(signals.story_tags.includes('Time travel'))
  assert.ok(signals.story_tags.includes('Rescue mission'))
  assert.ok(signals.character_tags.includes('Astronaut'))
})

test('keeps empty or generic catalogue metadata from inventing signals', () => {
  const signals = inferMovieDnaSignals({
    genre: '',
    short_description: 'A story about a person and their day.',
  })

  assert.deepEqual(signals.genre_tags, [])
  assert.deepEqual(signals.mood_tags, [])
  assert.deepEqual(signals.theme_tags, [])
  assert.deepEqual(signals.story_tags, [])
  assert.deepEqual(signals.visual_tags, [])
  assert.deepEqual(signals.setting_tags, [])
  assert.deepEqual(signals.character_tags, [])
})

test('does not infer core Love or Memory themes from casual mentions', () => {
  const signals = inferMovieDnaSignals({
    source_summary_en: 'He loves his brother and remembers the day they first met.',
  })

  assert.ok(!signals.theme_tags.includes('Love'))
  assert.ok(!signals.theme_tags.includes('Memory'))
})


test('splits dot and middle-dot genre separators and canonicalizes science fiction aliases', () => {
  const signals = inferMovieDnaSignals({
    genre: 'Animation · Adventure . SCI-FI / Fantasy',
  })

  assert.deepEqual(signals.genre_tags, ['Animation', 'Adventure', 'Science Fiction', 'Fantasy'])
})

test('does not infer a dark mood from the title phrase The Dark Knight', () => {
  const signals = inferMovieDnaSignals({
    title: 'The Dark Knight',
    source_summary_en: 'The Dark Knight is a superhero film about a masked hero protecting Gotham.',
  })

  assert.ok(!signals.mood_tags.includes('Dark'))
})

test('recognizes dark tone language in True Detective-like crime descriptions', () => {
  const signals = inferMovieDnaSignals({
    title: 'True Detective',
    short_description: 'True Detective is a dark, atmospheric crime mystery following two investigators through a grim case.',
  })

  assert.ok(signals.mood_tags.includes('Dark'))
  assert.ok(signals.story_tags.includes('Investigation'))
})

test('a detective mention alone does not create an Investigation story signal', () => {
  const signals = inferMovieDnaSignals({
    short_description: 'A detective works to protect a small town from a looming threat.',
  })

  assert.ok(signals.character_tags.includes('Detective'))
  assert.ok(!signals.story_tags.includes('Investigation'))
})


test('does not trust a curated tag that is only a word in the title', () => {
  assert.deepEqual(
    filterTitleWordCollisions('The Dark Knight', ['Dark'], []),
    [],
  )
})

test('keeps a title-colliding curated tag when the description independently supports it', () => {
  assert.deepEqual(
    filterTitleWordCollisions('True Detective', ['Dark'], ['Dark']),
    ['Dark'],
  )
})


test('does not infer Dark from a partial title phrase without tone context', () => {
  const signals = inferMovieDnaSignals({
    title: 'The Dark Knight',
    source_summary_en: 'The vigilante is widely known as the Dark Knight.',
  })

  assert.ok(!signals.mood_tags.includes('Dark'))
})

test('does not confuse dark hair with a dark story mood', () => {
  const signals = inferMovieDnaSignals({
    title: 'True Detective',
    short_description: 'A dark-haired detective protects a quiet town.',
  })

  assert.ok(!signals.mood_tags.includes('Dark'))
  assert.ok(signals.character_tags.includes('Detective'))
  assert.ok(!signals.story_tags.includes('Investigation'))
})
