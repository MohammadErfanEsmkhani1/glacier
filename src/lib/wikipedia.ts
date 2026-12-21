export type WikipediaCatalogueTitle = {
  id: string
  title: string
  kind: string
  release_year: number | null
}

export type WikipediaArticle = {
  pageId: number
  pageTitle: string
  summary: string
  pageUrl: string
  kind: 'Movie' | 'TV series'
  releaseYear: number | null
  titleExact: boolean
  yearVerified: boolean
  relevance: number
}

type SearchHit = {
  pageid: number
  title: string
  snippet?: string
}

type ExtractPage = {
  pageid: number
  title: string
  extract?: string
  pageprops?: { disambiguation?: string }
}

const EN_STOP_WORDS = new Set((
  'about after again against all also although always am an and any are as at be because been before being between both but by came can could did do does doing down during each either else for from get got had has have having he her here hers him his how i if in into is it its itself just like may me might more most much must my myself neither no nor not of off on once only or other our ours out over own same she should since so some such than that the their theirs them themselves then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your'
).split(' '))

const FA_STOP_WORDS = new Set((
  'از به با در را و یا که این آن برای یک یکم من تو او ما شما آنها هست است بود شد می های درباره روی تا اگر اما هم هر چه کجا چرا چگونه فیلمی داستان'
).split(' '))

function apiFor(text: string) {
  return /[\u0600-\u06FF]/.test(text)
    ? 'https://fa.wikipedia.org/w/api.php'
    : 'https://en.wikipedia.org/w/api.php'
}

function normalizeText(value: string) {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/[ك]/g, 'ک')
}

function tokensFor(value: string) {
  const normalized = normalizeText(value)
  const isPersian = /[\u0600-\u06FF]/.test(value)
  const stopWords = isPersian ? FA_STOP_WORDS : EN_STOP_WORDS
  return [...new Set((normalized.match(/[\p{L}\p{N}]{2,}/gu) ?? [])
    .filter((token) => !stopWords.has(token) && !/^\d+$/.test(token)))]
}

function normalizeTitle(value: string) {
  return normalizeText(value)
    .replace(/\s*\((?:\d{4}\s+)?(?:film|movie|television film|tv film|tv series|television series)\)\s*$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function titleScore(expected: string, actual: string) {
  const a = normalizeTitle(expected)
  const b = normalizeTitle(actual)
  if (!a || !b) return 0
  if (a === b) return 1
  if (a.startsWith(b + ' ') || b.startsWith(a + ' ')) return 0.9
  const aTokens = new Set(tokensFor(a))
  const bTokens = new Set(tokensFor(b))
  if (!aTokens.size || !bTokens.size) return 0
  const intersection = [...aTokens].filter((token) => bTokens.has(token)).length
  return intersection / new Set([...aTokens, ...bTokens]).size
}

function cleanSnippet(value: string) {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

async function wikipediaApi<T>(endpoint: string, params: Record<string, string>): Promise<T> {
  const url = new URL(endpoint)
  url.search = new URLSearchParams({
    ...params,
    format: 'json',
    formatversion: '2',
    origin: '*',
  }).toString()

  const response = await fetch(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    signal: AbortSignal.timeout(12000),
  })

  if (!response.ok) {
    if (response.status === 429 || response.status === 503) {
      throw new Error('Wikipedia is temporarily rate-limiting searches. Please try again shortly.')
    }
    throw new Error('Wikipedia search returned HTTP ' + response.status + '.')
  }

  const payload = await response.json() as T & { error?: { info?: string } }
  if (payload.error) throw new Error(payload.error.info || 'Wikipedia could not complete the search.')
  return payload
}

function articleKind(pageTitle: string, extract: string, snippet: string): 'Movie' | 'TV series' | null {
  const descriptor = pageTitle.match(/\(([^()]*)\)\s*$/)?.[1]?.toLowerCase() ?? ''
  if (/film|movie/.test(descriptor)) return 'Movie'
  if (/tv series|television series|series|miniseries/.test(descriptor)) return 'TV series'

  const opening = normalizeText((extract + ' ' + snippet).slice(0, 5000))
  const seriesPattern = /television series|tv series|web series|miniseries|مجموعه تلویزیونی|مجموعهٔ تلویزیونی|سریال/
  const filmPattern = /\bfilm\b|\bmovie\b|feature film|فیلم سینمایی|فیلمی|فیلم/
  const hasSeries = seriesPattern.test(opening)
  const hasFilm = filmPattern.test(opening)
  if (hasSeries && !hasFilm) return 'TV series'
  if (hasFilm && !hasSeries) return 'Movie'
  if (hasFilm) return 'Movie'
  if (hasSeries) return 'TV series'
  return null
}

function releaseYear(pageTitle: string, extract: string) {
  const titleYear = pageTitle.match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\s+(?:film|movie|series)/i)
  const contextYear = (extract.slice(0, 5000).match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/) ?? [])[1]
  const year = titleYear?.[1] ?? contextYear
  return year ? Number(year) : null
}

async function fetchPageExtracts(endpoint: string, hits: SearchHit[], maxChars = 11000) {
  if (!hits.length) return [] as ExtractPage[]
  const payload = await wikipediaApi<{ query?: { pages?: ExtractPage[] } }>(endpoint, {
    action: 'query',
    prop: 'extracts|pageprops',
    pageids: hits.map((hit) => String(hit.pageid)).join('|'),
    exchars: String(maxChars),
    explaintext: '1',
    exsectionformat: 'plain',
    redirects: '1',
  })
  return payload.query?.pages ?? []
}

const GENERIC_CLUE_WORDS = new Set([
  ...EN_STOP_WORDS,
  'movie', 'movies', 'film', 'films', 'cinema', 'story', 'stories',
  'about', 'something', 'someone', 'somewhere', 'kind', 'type',
  'based', 'where', 'when', 'what', 'which', 'whose', 'there',
])

const CONCEPT_ALIASES: Record<string, string[]> = {
  block: ['block', 'blocks', 'voxel', 'voxels', 'cube', 'cubes', 'cubic', 'minecraft'],
  blocks: ['block', 'blocks', 'voxel', 'voxels', 'cube', 'cubes', 'cubic', 'minecraft'],
  voxel: ['voxel', 'voxels', 'block', 'blocks', 'cube', 'cubes', 'minecraft'],
  voxels: ['voxel', 'voxels', 'block', 'blocks', 'cube', 'cubes', 'minecraft'],
  craft: ['craft', 'crafts', 'crafting', 'build', 'building', 'mining', 'minecraft'],
  crafting: ['craft', 'crafts', 'crafting', 'build', 'building', 'mining', 'minecraft'],
  build: ['build', 'building', 'craft', 'crafting', 'blocks', 'minecraft'],
  building: ['build', 'building', 'craft', 'crafting', 'blocks', 'minecraft'],
  minecraft: ['minecraft', 'blocks', 'block', 'crafting', 'craft', 'voxel'],
  'video': ['video', 'game', 'videogame', 'adaptation'],
  game: ['game', 'video', 'videogame', 'adaptation'],
}

function clueConcepts(description: string) {
  const tokens = tokensFor(description).filter((token) => !GENERIC_CLUE_WORDS.has(token))
  return tokens.map((token) => ({
    token,
    aliases: CONCEPT_ALIASES[token] ?? [token],
  }))
}

export function expandDetectiveClues(description: string) {
  const concepts = clueConcepts(description)
  const expanded = new Set<string>()
  for (const concept of concepts) {
    for (const alias of concept.aliases) expanded.add(alias)
  }
  return [...expanded].slice(0, 28).join(' ')
}

function queryVariants(description: string) {
  const concepts = clueConcepts(description)
  const queries = new Set<string>()
  const allTerms = [...new Set(concepts.flatMap((concept) => concept.aliases))]
  if (allTerms.length) queries.add(allTerms.slice(0, 16).join(' OR '))
  for (const concept of concepts.slice(0, 3)) {
    if (concept.aliases.length > 1) {
      queries.add(concept.aliases.slice(0, 9).join(' OR '))
    } else {
      queries.add(concept.token)
    }
  }
  return [...queries].slice(0, 4)
}

function containsTerm(text: string, term: string) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(?:^|[^\\p{L}\\p{N}])' + escaped + '(?:$|[^\\p{L}\\p{N}])', 'u').test(text)
}

export async function searchWikipediaFromDescription(description: string): Promise<WikipediaArticle[]> {
  const concepts = clueConcepts(description)
  if (!concepts.length) {
    throw new Error('Add a specific scene, object, character, or story detail so Wikipedia can search meaningfully.')
  }

  const endpoint = apiFor(description)
  const queries = queryVariants(description)
  const searchResponses = await Promise.all(queries.map((srsearch) =>
    wikipediaApi<{ query?: { search?: SearchHit[] } }>(endpoint, {
      action: 'query',
      list: 'search',
      srsearch,
      srnamespace: '0',
      srwhat: 'text',
      srlimit: '20',
      srprop: 'snippet',
      srsort: 'relevance',
    })
  ))

  const hitsById = new Map<number, SearchHit>()
  for (const response of searchResponses) {
    for (const hit of response.query?.search ?? []) {
      if (typeof hit.pageid === 'number' && typeof hit.title === 'string') {
        const previous = hitsById.get(hit.pageid)
        hitsById.set(hit.pageid, {
          pageid: hit.pageid,
          title: hit.title,
          snippet: [previous?.snippet, hit.snippet].filter(Boolean).join(' '),
        })
      }
    }
  }

  const hits = [...hitsById.values()].slice(0, 40)
  if (!hits.length) return []

  const pages = await fetchPageExtracts(endpoint, hits)
  const results = pages.flatMap((page) => {
    if (page.pageprops?.disambiguation !== undefined) return []
    const hit = hitsById.get(page.pageid)
    const extract = page.extract?.trim() ?? ''
    if (!hit || extract.length < 120) return []
    const snippet = cleanSnippet(hit.snippet ?? '')
    const kind = articleKind(page.title, extract, snippet)
    if (!kind) return []

    const titleText = normalizeText(page.title)
    const articleText = normalizeText(page.title + ' ' + snippet + ' ' + extract)
    const matchedConcepts = concepts.filter((concept) =>
      concept.aliases.some((alias) => containsTerm(articleText, normalizeText(alias)))
    )
    if (!matchedConcepts.length) return []

    const titleHits = concepts.filter((concept) =>
      concept.aliases.some((alias) => containsTerm(titleText, normalizeText(alias)))
    ).length
    const conceptCoverage = matchedConcepts.length / concepts.length
    const score = Math.min(0.99, 0.48 + conceptCoverage * 0.38 + Math.min(titleHits, 2) * 0.06)

    return [{
      pageId: page.pageid,
      pageTitle: page.title,
      summary: extract.slice(0, 1500),
      pageUrl: endpoint.replace('/w/api.php', '/?curid=') + page.pageid,
      kind,
      releaseYear: releaseYear(page.title, extract),
      titleExact: false,
      yearVerified: false,
      relevance: score,
    }]
  })

  return results
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 8)
}

export async function findWikipediaSynopsisForTitle(title: WikipediaCatalogueTitle) {
  const endpoint = 'https://en.wikipedia.org/w/api.php'
  const hitsById = new Map<number, SearchHit>()

  const direct = await wikipediaApi<{ query?: { pages?: ExtractPage[] } }>(endpoint, {
    action: 'query',
    titles: title.title,
    redirects: '1',
    prop: 'extracts|pageprops',
    exchars: '11000',
    explaintext: '1',
    exsectionformat: 'plain',
  })
  for (const page of direct.query?.pages ?? []) {
    if (typeof page.pageid === 'number' && page.pageid > 0) {
      hitsById.set(page.pageid, { pageid: page.pageid, title: page.title })
    }
  }

  const titleSearch = await wikipediaApi<{ query?: { search?: SearchHit[] } }>(endpoint, {
    action: 'query',
    list: 'search',
    srsearch: title.title,
    srnamespace: '0',
    srwhat: 'title',
    srlimit: '10',
    srprop: 'snippet',
  })
  for (const hit of titleSearch.query?.search ?? []) hitsById.set(hit.pageid, hit)

  const textSearch = await wikipediaApi<{ query?: { search?: SearchHit[] } }>(endpoint, {
    action: 'query',
    list: 'search',
    srsearch: title.title,
    srnamespace: '0',
    srwhat: 'text',
    srlimit: '10',
    srprop: 'snippet',
  })
  for (const hit of textSearch.query?.search ?? []) hitsById.set(hit.pageid, hit)

  const hits = [...hitsById.values()]
    .map((hit) => ({ ...hit, score: titleScore(title.title, hit.title) }))
    .filter((hit) => hit.score >= 0.55)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)

  const pages = await fetchPageExtracts(endpoint, hits, 11000)
  const isSeries = /series|television|tv|miniseries/.test(title.kind.toLowerCase())
  const candidates = pages.flatMap((page) => {
    if (page.pageprops?.disambiguation !== undefined || !page.extract || page.extract.length < 120) return []
    const type = articleKind(page.title, page.extract, '')
    if (!type || (isSeries ? type !== 'TV series' : type !== 'Movie')) return []
    const exact = normalizeTitle(page.title) === normalizeTitle(title.title)
    const yearPattern = title.release_year === null ? null : new RegExp('\\b' + title.release_year + '\\b')
    const yearVerified = yearPattern !== null && (
      yearPattern.test(page.title) || yearPattern.test(page.extract.slice(0, 5000))
    )
    return [{
      pageId: page.pageid,
      pageTitle: page.title,
      summary: page.extract.slice(0, 6000),
      pageUrl: endpoint.replace('/w/api.php', '/?curid=') + page.pageid,
      kind: type,
      releaseYear: releaseYear(page.title, page.extract),
      titleExact: exact,
      yearVerified,
      relevance: titleScore(title.title, page.title),
    }]
  }).sort((a, b) =>
    Number(b.titleExact && b.yearVerified) - Number(a.titleExact && a.yearVerified)
    || b.relevance - a.relevance
  )

  const best = candidates[0]
  if (!best) {
    return { found: false as const, reason: 'Wikipedia did not return a reliable article matching this catalogue title.' }
  }

  return { found: true as const, ...best }
}
