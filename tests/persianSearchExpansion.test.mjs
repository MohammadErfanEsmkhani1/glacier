import assert from 'node:assert/strict'
import test from 'node:test'
import { expandPersianSearchQuery, normalizePersianSearchPhrase } from '../src/lib/persianSearchExpansion.ts'

test('expands Persian شعبده‌بازی to close subtitle wording without replacing the original term', () => {
  const expansion = expandPersianSearchQuery('شعبده‌بازی')

  assert.ok(expansion)
  assert.match(expansion.synonymQueryText, /تردستی/)
  assert.match(expansion.synonymQueryText, /چشم بندی/)
  assert.match(expansion.synonymEmbeddingText, /چشم بندی/)
  assert.equal(expansion.synonymEmbeddingText.includes('OR'), false)
  assert.equal(expansion.synonymQueryText.includes('شعبده بازی'), false)
})

test('normalizes Persian ZWNJ, Arabic Yeh, and Kaf spellings', () => {
  assert.equal(
    normalizePersianSearchPhrase('شعبده‌بازي'),
    normalizePersianSearchPhrase('شعبده بازی'),
  )
  assert.ok(expandPersianSearchQuery('شعبده‌بازي'))
})

test('does not expand English queries', () => {
  assert.equal(expandPersianSearchQuery('a magician performs sleight of hand'), null)
})

test('does not add unrelated Persian synonyms when no curated phrase matches', () => {
  assert.equal(expandPersianSearchQuery('بتمن در شهر گاتهام'), null)
})

test('also recognizes the reverse Persian wording direction', () => {
  const expansion = expandPersianSearchQuery('تردستی')

  assert.ok(expansion)
  assert.match(expansion.synonymQueryText, /شعبده بازی/)
})
