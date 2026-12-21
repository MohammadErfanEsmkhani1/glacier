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

type SearchPage = ExtractPage & { fullurl?: string }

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
    headers: {
      Accept: 'application/json',
      'Api-User-Agent': 'GlacierMovieDetective/1.0 (https://glacier-beta-coral.vercel.app/)',
    },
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

async function searchPagesWithExtracts(endpoint: string, query: string, limit = 20): Promise<SearchPage[]> {
  const payload = await wikipediaApi<{ query?: { pages?: SearchPage[] } }>(endpoint, {
    action: 'query',
    generator: 'search',
    gsrsearch: query,
    gsrnamespace: '0',
    gsrwhat: 'text',
    gsrlimit: String(limit),
    gsrsort: 'relevance',
    prop: 'info|extracts|pageprops',
    inprop: 'url',
    exintro: '1',
    explaintext: '1',
    exchars: '11000',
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
  const groupedConcepts = concepts.slice(0, 4).map((concept) => {
    const terms = concept.aliases.slice(0, 7).map((term) => '"' + term.replace(/"/g, '') + '"')
    return '(' + terms.join(' OR ') + ')'
  })
  const originalTerms = tokensFor(description).filter((token) => !GENERIC_CLUE_WORDS.has(token))
  if (originalTerms.length) {
    queries.add('(' + originalTerms.map((term) => '"' + term + '"').join(' OR ') + ') AND (film OR movie OR series OR adaptation)')
  }
  if (groupedConcepts.length >= 2) {
    queries.add(groupedConcepts.join(' AND ') + ' AND (film OR movie OR series OR adaptation)')
  }
  if (allTerms.length) {
    queries.add('(' + allTerms.slice(0, 18).map((term) => '"' + term + '"').join(' OR ') + ') AND (film OR movie OR series OR adaptation)')
    queries.add(allTerms.slice(0, 10).join(' OR '))
  }
  return [...queries].slice(0, 3)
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
  const pagesById = new Map<number, SearchPage>()
  const failures: string[] = []

  // Use MediaWiki's generator=search so each successful request returns
  // candidate page metadata and its plain-text lead extract together.
  // Run queries sequentially: Wikimedia asks API clients to avoid bursts,
  // and a single failed variant must not discard successful results.
  for (const query of queries) {
    try {
      const pages = await searchPagesWithExtracts(endpoint, query, 20)
      for (const page of pages) {
        if (typeof page.pageid === 'number' && page.pageid > 0) {
          const previous = pagesById.get(page.pageid)
          if (!previous || (page.extract?.length ?? 0) > (previous.extract?.length ?? 0)) {
            pagesById.set(page.pageid, page)
          }
        }
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : 'A Wikipedia search variant failed.')
    }
    if (queries.length > 1) await new Promise((resolve) => setTimeout(resolve, 250))
  }

  if (!pagesById.size && failures.length) throw new Error(failures[0])
  if (!pagesById.size) return []

  const results = [...pagesById.values()].flatMap((page) => {
    if (page.pageprops?.disambiguation !== undefined) return []
    const extract = page.extract?.trim() ?? ''
    if (extract.length < 120) return []
    const kind = articleKind(page.title, extract, '')
    if (!kind) return []

    const titleText = normalizeText(page.title)
    const articleText = normalizeText(page.title + ' ' + extract)
    const matchedConcepts = concepts.filter((concept) => {
      const scoringAliases = concept.token === 'minecraft'
        ? concept.aliases
        : concept.aliases.filter((alias) => alias !== 'minecraft')
      return scoringAliases.some((alias) => containsTerm(articleText, normalizeText(alias)))
    })
    // Minecraft is a bridge concept in both the block and crafting alias
    // groups. Count it once as a title-level signal, not twice as proof that
    // both independent clues matched. This still lets the film page surface
    // when its lead extract does not repeat every gameplay synonym.
    const minecraftTitleHit = concepts.some((concept) => concept.aliases.includes('minecraft'))
      && containsTerm(titleText, 'minecraft')
    if (!matchedConcepts.length && !minecraftTitleHit) return []

    const titleHits = concepts.filter((concept) =>
      (concept.token === 'minecraft' ? concept.aliases : concept.aliases.filter((alias) => alias !== 'minecraft'))
        .some((alias) => containsTerm(titleText, normalizeText(alias)))
    ).length + (minecraftTitleHit ? 1 : 0)
    const conceptCoverage = matchedConcepts.length / concepts.length
    const bridgeBonus = minecraftTitleHit && matchedConcepts.length === 0 ? 0.12 : 0
    const score = Math.min(0.98, 0.42 + conceptCoverage * 0.42 + Math.min(titleHits, 2) * 0.07 + bridgeBonus)

    return [{
      pageId: page.pageid,
      pageTitle: page.title,
      summary: extract.slice(0, 1500),
      pageUrl: page.fullurl || endpoint.replace('/w/api.php', '/?curid=') + page.pageid,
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
  const pagesById = new Map<number, SearchPage>()
  const failures: string[] = []

  try {
    const direct = await wikipediaApi<{ query?: { pages?: SearchPage[] } }>(endpoint, {
      action: 'query',
      titles: title.title,
      redirects: '1',
      prop: 'info|extracts|pageprops',
      inprop: 'url',
      exintro: '1',
      explaintext: '1',
      exchars: '11000',
      exsectionformat: 'plain',
    })
    for (const page of direct.query?.pages ?? []) {
      if (typeof page.pageid === 'number' && page.pageid > 0) pagesById.set(page.pageid, page)
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : 'The direct Wikipedia lookup failed.')
  }

  try {
    const searched = await searchPagesWithExtracts(endpoint, '"' + title.title.replace(/"/g, '') + '"', 20)
    for (const page of searched) {
      if (typeof page.pageid === 'number' && page.pageid > 0) pagesById.set(page.pageid, page)
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : 'The Wikipedia search lookup failed.')
  }

  const pages = [...pagesById.values()]
  const isSeries = /series|television|tv|miniseries/.test(title.kind.toLowerCase())
  const candidates = pages.flatMap((page) => {
    if (page.pageprops?.disambiguation !== undefined || !page.extract || page.extract.length < 80) return []
    const type = articleKind(page.title, page.extract, '')
    if (!type || (isSeries ? type !== 'TV series' : type !== 'Movie')) return []
    const score = titleScore(title.title, page.title)
    if (score < 0.55) return []
    const yearPattern = title.release_year === null ? null : new RegExp('\\b' + title.release_year + '\\b')
    const yearVerified = yearPattern !== null && (
      yearPattern.test(page.title) || yearPattern.test(page.extract.slice(0, 5000))
    )
    return [{
      pageId: page.pageid,
      pageTitle: page.title,
      summary: page.extract.trim().slice(0, 6000),
      pageUrl: page.fullurl || endpoint.replace('/w/api.php', '/?curid=') + page.pageid,
      kind: type,
      releaseYear: releaseYear(page.title, page.extract),
      titleExact: normalizeTitle(page.title) === normalizeTitle(title.title),
      yearVerified,
      relevance: score,
    }]
  }).sort((a, b) =>
    Number(b.titleExact && b.yearVerified) - Number(a.titleExact && a.yearVerified)
    || Number(b.titleExact) - Number(a.titleExact)
    || Number(b.yearVerified) - Number(a.yearVerified)
    || b.relevance - a.relevance
  )
  const best = candidates[0]
  if (!best) return { found: false as const, reason: 'Wikipedia did not return a reliable article matching this catalogue title.' }
  return { found: true as const, ...best }
}
