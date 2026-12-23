import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDetectiveSearchPlan } from '../src/lib/detectiveSearch.ts'

test('understands genres and spelling variants as one broad concept', () => {
  const plan = buildDetectiveSearchPlan('A movie about superheros')
  assert.equal(plan.queryGroups.length, 1)
  assert.ok(plan.queryGroups[0].includes('superhero'))
  assert.ok(plan.queryGroups[0].includes('vigilante'))
  assert.equal(plan.excludedGroups.length, 0)
})

test('keeps independent character clues separate', () => {
  const plan = buildDetectiveSearchPlan('a grandpa and his son')
  assert.equal(plan.queryGroups.length, 2)
  assert.ok(plan.conceptKeys.includes('age-older-person'))
  assert.ok(plan.conceptKeys.includes('age-young-person'))
  assert.ok(plan.queryGroups.some((group) => group.includes('explorer')))
  assert.ok(plan.queryGroups.some((group) => group.includes('grandchild')))
  assert.ok(plan.queryGroups.every((group) => !group.split('|').includes('son')))
})

test('recognizes objects and game-world clues without a special whole-query rule', () => {
  const plan = buildDetectiveSearchPlan('a movie about blocks')
  assert.equal(plan.queryGroups.length, 1)
  assert.ok(plan.queryGroups[0].includes('minecraft'))
  assert.ok(plan.queryGroups[0].includes('voxel'))
})

test('parses several different clue dimensions compositionally', () => {
  const plan = buildDetectiveSearchPlan('a dark animated adventure about a robot in outer space')
  assert.ok(plan.conceptKeys.includes('mood-dark'))
  assert.ok(plan.conceptKeys.includes('genre-animation'))
  assert.ok(plan.conceptKeys.includes('genre-adventure'))
  assert.ok(plan.conceptKeys.includes('character-robot-ai'))
  assert.ok(plan.conceptKeys.includes('setting-outer-space'))
  assert.ok(plan.queryGroups.length >= 5)
})

test('supports plot phrases and their lexical variants', () => {
  const plan = buildDetectiveSearchPlan('a story about traveling through time to save humanity')
  assert.ok(plan.conceptKeys.includes('plot-time-travel'))
  assert.ok(plan.conceptKeys.includes('plot-rescue'))
})

test('keeps negative clues out of the positive search groups', () => {
  const plan = buildDetectiveSearchPlan('a funny movie without horror')
  assert.ok(plan.conceptKeys.includes('genre-comedy'))
  assert.ok(plan.excludedGroups.some((group) => group.includes('horror')))
  assert.ok(plan.queryGroups.every((group) => !group.includes('horror')))
})

test('supports direct short-title searches', () => {
  const plan = buildDetectiveSearchPlan('Up')
  assert.equal(plan.queryGroups.length, 1)
  assert.ok(plan.queryGroups[0].split('|').includes('up'))
})

test('uses typo correction only when there is a clear concept match', () => {
  const plan = buildDetectiveSearchPlan('a supehero movie')
  assert.equal(plan.queryGroups.length, 1)
  assert.ok(plan.queryGroups[0].includes('superhero'))
})

test('does not turn filler-only queries into broad catalogue searches', () => {
  const plan = buildDetectiveSearchPlan('a movie about a story')
  assert.equal(plan.queryGroups.length, 0)
})

test('preserves unknown story details as searchable clues', () => {
  const plan = buildDetectiveSearchPlan('a lighthouse keeper receives strange radio messages')
  assert.ok(plan.queryGroups.some((group) => group.includes('lighthouse')))
  assert.ok(plan.queryGroups.some((group) => group.includes('radio')))
  assert.ok(plan.queryGroups.some((group) => group.includes('message')))
})

test('combines a setting, character, and plot without requiring one exact sentence', () => {
  const plan = buildDetectiveSearchPlan('a detective investigates a murder in a small town')
  assert.ok(plan.conceptKeys.includes('character-detective'))
  assert.ok(plan.conceptKeys.includes('plot-investigation') || plan.conceptKeys.includes('genre-crime'))
  assert.ok(plan.conceptKeys.includes('setting-small-town'))
  assert.ok(plan.queryGroups.length >= 3)
})

test('recognizes alternative phrasing for a journey and rescue story', () => {
  const plan = buildDetectiveSearchPlan('a group goes on a quest to protect a village')
  assert.ok(plan.conceptKeys.includes('plot-journey') || plan.queryGroups.some((group) => group.includes('quest')))
  assert.ok(plan.conceptKeys.includes('plot-rescue') || plan.queryGroups.some((group) => group.includes('protect')))
})

test('keeps a family word from becoming a duplicate concept clue', () => {
  const plan = buildDetectiveSearchPlan('a funny family comedy')
  assert.equal(plan.queryGroups.filter((group) => group.includes('comedy')).length, 1)
  assert.ok(plan.conceptKeys.includes('genre-comedy'))
})

test('recognizes common Persian genre and character clues', () => {
  const plan = buildDetectiveSearchPlan('یک فیلم ترسناک درباره ربات')
  assert.ok(plan.conceptKeys.includes('genre-horror'))
  assert.ok(plan.conceptKeys.includes('character-robot-ai'))
})
