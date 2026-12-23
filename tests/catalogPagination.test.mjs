import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchAllPages } from '../src/lib/paginatedQuery.ts'

test('fetchAllPages reads every range when the result exceeds one server page', async () => {
  const rows = Array.from({ length: 1203 }, (_, index) => ({ id: index + 1 }))
  const requestedRanges = []

  const result = await fetchAllPages(async (from, to) => {
    requestedRanges.push([from, to])
    return { data: rows.slice(from, to + 1), error: null }
  }, 500)

  assert.equal(result.length, 1203)
  assert.deepEqual(result, rows)
  assert.deepEqual(requestedRanges, [[0, 499], [500, 999], [1000, 1499]])
})

test('fetchAllPages returns an empty list for an empty query', async () => {
  const result = await fetchAllPages(async () => ({ data: [], error: null }))
  assert.deepEqual(result, [])
})

test('fetchAllPages propagates query errors and rejects invalid page sizes', async () => {
  await assert.rejects(
    () => fetchAllPages(async () => ({ data: null, error: { message: 'permission denied' } })),
    /permission denied/,
  )
  await assert.rejects(
    () => fetchAllPages(async () => ({ data: [], error: null }), 0),
    /positive integer/,
  )
})
