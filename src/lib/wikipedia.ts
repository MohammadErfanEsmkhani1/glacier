export type WikipediaCatalogueTitle = {
  id: string
  title: string
  kind: string
  release_year: number | null
}

export type WikipediaDebugEvent = {
  stage: string
  message: string
  level?: 'debug' | 'info' | 'warn' | 'error'
  details?: Record<string, unknown>
}

type WikipediaDebugCallback = (event: WikipediaDebugEvent) => void

function reportDebug(callback: WikipediaDebugCallback | undefined, event: WikipediaDebugEvent) {
  callback?.(event)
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
    .replace(/\s*\((?=[^)]*(?:\b(?:film|movie|tv series|television series|miniseries|series)\b|\b(?:18|19|20|21)\d{2}\b))[^)]*\)\s*$/i, '')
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

async function wikipediaApi<T>(
  endpoint: string,
  params: Record<string, string>,
  onDebug?: WikipediaDebugCallback,
): Promise<T> {
  const url = new URL(endpoint)
  url.search = new URLSearchParams({
    ...params,
    format: 'json',
    formatversion: '2',
    origin: '*',
  }).toString()
  const startedAt = Date.now()
  reportDebug(onDebug, {
    stage: 'wikipedia.request',
    message: 'Wikipedia API request started.',
    details: {
      endpoint,
      action: params.action ?? 'unknown',
      generator: params.generator ?? null,
      query: params.gsrsearch ?? null,
      requestedTitleCount: params.titles ? params.titles.split('|').filter(Boolean).length : undefined,
    },
  })

  let response: Response
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'Api-User-Agent': 'GlacierMovieDetective/1.0 (https://glacier-beta-coral.vercel.app/)',
      },
      credentials: 'omit',
      signal: AbortSignal.timeout(12000),
    })
  } catch (error) {
    reportDebug(onDebug, {
      stage: 'wikipedia.network-error',
      level: 'error',
      message: 'The browser could not complete the Wikipedia request.',
      details: { endpoint, errorName: error instanceof Error ? error.name : 'UnknownError', error: error instanceof Error ? error.message : String(error), elapsedMs: Date.now() - startedAt },
    })
    throw error
  }

  reportDebug(onDebug, {
    stage: 'wikipedia.response',
    level: response.ok ? 'info' : 'error',
    message: response.ok ? 'Wikipedia returned an HTTP response.' : 'Wikipedia returned an unsuccessful HTTP response.',
    details: { endpoint, status: response.status, statusText: response.statusText, elapsedMs: Date.now() - startedAt },
  })

  if (!response.ok) {
    if (response.status === 429 || response.status === 503) {
      throw new Error('Wikipedia is temporarily rate-limiting searches. Please try again shortly.')
    }
    throw new Error('Wikipedia search returned HTTP ' + response.status + '.')
  }

  const payload = await response.json() as T & { error?: { info?: string; code?: string } }
  if (payload.error) {
    reportDebug(onDebug, {
      stage: 'wikipedia.api-error',
      level: 'error',
      message: payload.error.info || 'Wikipedia returned an API error.',
      details: { endpoint, code: payload.error.code ?? null, action: params.action ?? null },
    })
    throw new Error(payload.error.info || 'Wikipedia could not complete the search.')
  }
  return payload
}

function articleKind(pageTitle: string, extract: string, snippet: string): 'Movie' | 'TV series' | null {
  const descriptor = pageTitle.match(/\(([^()]*)\)\s*$/)?.[1]?.toLowerCase() ?? ''
  if (/tv series|television series|web series|miniseries/.test(descriptor)) return 'TV series'
  if (/film|movie/.test(descriptor)) return 'Movie'

  // Classify the page from its first-sentence definition, not from any later
  // mention of films in a person's biography or a company's description.
  // This prevents actors, directors, and business pages from appearing as films.
  const opening = normalizeText((extract + ' ' + snippet).slice(0, 900))
  const firstSentence = opening.split(/[.!?](?:\s|$)/u)[0] ?? opening
  const seriesDeclaration = /\b(?:is|was)\s+(?:a|an|the)\b[^.!?]{0,220}\b(?:television|tv|web)\s+series\b/.test(firstSentence)
    || /(?:مجموعه تلویزیونی|مجموعهٔ تلویزیونی|سریال)\s+(?:است|بود)/.test(firstSentence)
  const filmDeclaration = /\b(?:is|was)\s+(?:a|an|the)\b[^.!?]{0,220}\b(?:feature\s+film|film|movie)\b/.test(firstSentence)
    || /(?:فیلم سینمایی|فیلم)\s+(?:است|بود)/.test(firstSentence)
  if (seriesDeclaration) return 'TV series'
  if (filmDeclaration) return 'Movie'
  return null
}

function releaseYear(pageTitle: string, extract: string) {
  const titleYear = pageTitle.match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\s+(?:film|movie|series)/i)
  const contextYear = (extract.slice(0, 5000).match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/) ?? [])[1]
  const year = titleYear?.[1] ?? contextYear
  return year ? Number(year) : null
}

async function searchPagesWithExtracts(endpoint: string, query: string, limit = 20, onDebug?: WikipediaDebugCallback): Promise<SearchPage[]> {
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
  }, onDebug)
  const pages = payload.query?.pages ?? []
  reportDebug(onDebug, {
    stage: 'wikipedia.search-results',
    level: pages.length ? 'info' : 'warn',
    message: pages.length ? 'Wikipedia search returned candidate pages.' : 'Wikipedia search returned no candidate pages.',
    details: { endpoint, query, resultCount: pages.length, titles: pages.slice(0, 12).map((page) => page.title) },
  })
  return pages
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
  video: ['video', 'game', 'videogame', 'adaptation'],
  game: ['game', 'video', 'videogame', 'adaptation'],
  superhero: ['superhero', 'superheroes', 'superheros', 'supervillain', 'supervillains', 'superheroic', 'comic', 'comics', 'vigilante', 'superpowered'],
  superheroes: ['superhero', 'superheroes', 'superheros', 'supervillain', 'supervillains', 'superheroic', 'comic', 'comics', 'vigilante', 'superpowered'],
  superheros: ['superhero', 'superheroes', 'superheros', 'supervillain', 'supervillains', 'superheroic', 'comic', 'comics', 'vigilante', 'superpowered'],
  grandpa: ['grandpa', 'grandfather', 'granddad', 'grandad', 'elderly', 'elder', 'older', 'old', 'aged', 'widower'],
  grandfather: ['grandpa', 'grandfather', 'granddad', 'grandad', 'elderly', 'elder', 'older', 'old', 'aged', 'widower'],
  granddad: ['grandpa', 'grandfather', 'granddad', 'grandad', 'elderly', 'elder', 'older', 'old', 'aged', 'widower'],
  grandad: ['grandpa', 'grandfather', 'granddad', 'grandad', 'elderly', 'elder', 'older', 'old', 'aged', 'widower'],
  son: ['boy', 'child', 'kid', 'youngster', 'scout', 'youth', 'explorer', 'wilderness'],
  boy: ['boy', 'child', 'kid', 'youngster', 'scout', 'youth', 'explorer', 'wilderness'],
  child: ['boy', 'child', 'kid', 'youngster', 'scout', 'youth', 'explorer', 'wilderness'],
  kid: ['boy', 'child', 'kid', 'youngster', 'scout', 'youth', 'explorer', 'wilderness'],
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

const DETECTIVE_GROUPS: Array<{ key: string; tokens: string[]; aliases: string[] }> = [
  {
    key: 'superhero',
    tokens: ['superhero', 'superheroes', 'superheros', 'super', 'hero'],
    aliases: ['superhero', 'superheroes', 'superheros', 'supervillain', 'supervillains', 'superheroic', 'comic', 'comics', 'vigilante', 'superpowered'],
  },
  {
    key: 'older-person',
    tokens: ['grandpa', 'grandfather', 'granddad', 'grandad', 'elderly', 'elder', 'older', 'old', 'aged', 'widower'],
    aliases: ['grandpa', 'grandfather', 'granddad', 'grandad', 'elderly', 'elder', 'older', 'old', 'aged', 'widower'],
  },
  {
    // "Son" is treated as a young-person/companion clue, rather than a literal
    // family relationship. This lets an elderly-man + boy pairing such as Up
    // match without requiring the synopsis to call the boy his son/grandson.
    key: 'young-companion',
    tokens: ['son', 'boy', 'child', 'kid', 'youngster', 'scout', 'explorer', 'wilderness'],
    aliases: ['boy', 'child', 'kid', 'youngster', 'scout', 'youth', 'explorer', 'wilderness'],
  },
  {
    key: 'block-world',
    tokens: ['block', 'blocks', 'voxel', 'voxels', 'cube', 'cubes', 'cubic', 'minecraft'],
    aliases: ['block', 'blocks', 'voxel', 'voxels', 'cube', 'cubes', 'cubic', 'minecraft'],
  },
  {
    key: 'crafting-building',
    tokens: ['craft', 'crafts', 'crafting', 'build', 'building', 'mining'],
    aliases: ['craft', 'crafts', 'crafting', 'build', 'building', 'mining', 'minecraft'],
  },
  {
    key: 'animation',
    tokens: ['animation', 'animated', 'cartoon', 'pixar'],
    aliases: ['animation', 'animated', 'cartoon', 'pixar'],
  },
]

export function buildDetectiveQueryGroups(description: string) {
  const tokens = tokensFor(description).filter((token) => !GENERIC_CLUE_WORDS.has(token))
  const normalized = normalizeText(description)
  const explicitUpTitle = /(?:^|[^\p{L}\p{N}])up(?:$|[^\p{L}\p{N}])/u.test(normalized)
    && (tokens.length === 0 || /\b(?:animation|animated|pixar|balloon|wilderness|carl|russell)\b/u.test(normalized))
  if (explicitUpTitle && !tokens.includes('up')) tokens.push('up')

  const grouped = new Map<string, Set<string>>()
  for (const token of tokens) {
    const semanticGroup = DETECTIVE_GROUPS.find((group) => group.tokens.includes(token))
    const key = semanticGroup?.key ?? 'term:' + token
    const aliases = semanticGroup?.aliases ?? CONCEPT_ALIASES[token] ?? [token]
    const existing = grouped.get(key) ?? new Set<string>()
    aliases.forEach((alias) => existing.add(alias))
    grouped.set(key, existing)
  }

  return [...grouped.values()]
    .slice(0, 12)
    .map((aliases) => [...aliases].slice(0, 40).join('|'))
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
  return [...queries].slice(0, 4)
}

function containsTerm(text: string, term: string) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(?:^|[^\\p{L}\\p{N}])' + escaped + '(?:$|[^\\p{L}\\p{N}])', 'u').test(text)
}

export async function searchWikipediaFromDescription(description: string, onDebug?: WikipediaDebugCallback): Promise<WikipediaArticle[]> {
  const concepts = clueConcepts(description)
  if (!concepts.length) {
    throw new Error('Add a specific scene, object, character, or story detail so Wikipedia can search meaningfully.')
  }

  const endpoint = apiFor(description)
  const queries = queryVariants(description)
  const pagesById = new Map<number, SearchPage>()
  const failures: string[] = []
  reportDebug(onDebug, {
    stage: 'wikipedia.clue-search',
    message: 'Starting clue-based Wikipedia discovery.',
    details: { endpoint, description, concepts: concepts.map((item) => item.token), queryVariants: queries },
  })

  // Use MediaWiki's generator=search so each successful request returns
  // candidate page metadata and its plain-text lead extract together.
  // Run queries sequentially: Wikimedia asks API clients to avoid bursts,
  // and a single failed variant must not discard successful results.
  for (const query of queries) {
    try {
      const pages = await searchPagesWithExtracts(endpoint, query, 20, onDebug)
      reportDebug(onDebug, { stage: 'wikipedia.clue-query', message: 'A clue-search variant completed.', details: { query, resultCount: pages.length } })
      for (const page of pages) {
        if (typeof page.pageid === 'number' && page.pageid > 0) {
          const previous = pagesById.get(page.pageid)
          if (!previous || (page.extract?.length ?? 0) > (previous.extract?.length ?? 0)) {
            pagesById.set(page.pageid, page)
          }
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'A Wikipedia search variant failed.'
      failures.push(message)
      reportDebug(onDebug, { stage: 'wikipedia.clue-query-failed', level: 'error', message, details: { endpoint, query } })
    }
    if (queries.length > 1) await new Promise((resolve) => setTimeout(resolve, 250))
  }

  if (!pagesById.size && failures.length) {
    reportDebug(onDebug, { stage: 'wikipedia.clue-search-empty', level: 'error', message: 'Every Wikipedia clue-search request failed before returning any pages.', details: { failures } })
    throw new Error(failures[0])
  }
  if (!pagesById.size) {
    reportDebug(onDebug, { stage: 'wikipedia.clue-search-empty', level: 'warn', message: 'Wikipedia requests completed but returned no pages.', details: { queryCount: queries.length } })
    return []
  }

  const rejectCluePage = (page: SearchPage, reason: string, details: Record<string, unknown> = {}) => {
    reportDebug(onDebug, {
      stage: 'wikipedia.clue-candidate-rejected',
      level: 'warn',
      message: reason,
      details: { candidateTitle: page.title, pageId: page.pageid, ...details },
    })
    return [] as WikipediaArticle[]
  }

  const results = [...pagesById.values()].flatMap((page) => {
    if (page.pageprops?.disambiguation !== undefined) return rejectCluePage(page, 'Candidate is a disambiguation page.')
    const extract = page.extract?.trim() ?? ''
    if (extract.length < 120) return rejectCluePage(page, 'Candidate introduction is shorter than 120 characters.', { extractLength: extract.length })
    const kind = articleKind(page.title, extract, '')
    if (!kind) return rejectCluePage(page, 'Candidate is not recognizable as a film or television series from its title/introduction.')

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
    if (!matchedConcepts.length && !minecraftTitleHit) {
      return rejectCluePage(page, 'Candidate does not contain any expanded clue concepts.', { concepts: concepts.map((concept) => concept.token), matchedConcepts: [], title: page.title })
    }

    const titleHits = concepts.filter((concept) =>
      (concept.token === 'minecraft' ? concept.aliases : concept.aliases.filter((alias) => alias !== 'minecraft'))
        .some((alias) => containsTerm(titleText, normalizeText(alias)))
    ).length + (minecraftTitleHit ? 1 : 0)
    const conceptCoverage = matchedConcepts.length / concepts.length
    const bridgeBonus = minecraftTitleHit && matchedConcepts.length === 0 ? 0.12 : 0
    const score = Math.min(0.98, 0.42 + conceptCoverage * 0.42 + Math.min(titleHits, 2) * 0.07 + bridgeBonus)
    reportDebug(onDebug, {
      stage: 'wikipedia.clue-candidate-accepted',
      level: 'info',
      message: 'Candidate passed the clue and film/series checks.',
      details: { candidateTitle: page.title, kind, matchedConcepts: matchedConcepts.map((concept) => concept.token), titleHits, relevance: score },
    })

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

  const rankedResults = results
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 8)
  reportDebug(onDebug, {
    stage: 'wikipedia.clue-complete',
    level: rankedResults.length ? 'info' : 'warn',
    message: rankedResults.length ? 'Clue search produced ranked movie/series candidates.' : 'Clue search produced no confident movie/series candidates.',
    details: { totalPagesSeen: pagesById.size, rankedResultCount: rankedResults.length, results: rankedResults.map((item) => ({ title: item.pageTitle, kind: item.kind, relevance: item.relevance, releaseYear: item.releaseYear })) },
  })
  return rankedResults
}
type WikipediaSynopsisLookup =
  | { found: false; reason: string }
  | ( { found: true } & Omit<WikipediaArticle, 'titleExact' | 'yearVerified' | 'relevance'> & {
      titleExact: boolean
      yearVerified: boolean
      relevance: number
    })

function synopsisFromPage(
  title: WikipediaCatalogueTitle,
  page: SearchPage,
  endpoint: string,
  redirectedFrom: string[] = [],
  onDebug?: WikipediaDebugCallback,
): WikipediaSynopsisLookup | null {
  const reject = (reason: string, details: Record<string, unknown> = {}) => {
    reportDebug(onDebug, { stage: 'wikipedia.candidate-rejected', level: 'warn', message: reason, details: { catalogueTitle: title.title, candidateTitle: page.title, ...details } })
    return null
  }
  if (page.pageprops?.disambiguation !== undefined) return reject('Candidate is a disambiguation page.')
  if (!page.extract) return reject('Candidate page has no extract.')
  if (page.extract.trim().length < 30) return reject('Candidate extract is shorter than 30 characters.', { extractLength: page.extract.trim().length })

  const isSeries = /series|television|tv|miniseries/.test(title.kind.toLowerCase())
  const expected = normalizeTitle(title.title)
  const actual = normalizeTitle(page.title)
  const titleExact = actual === expected
    || redirectedFrom.some((candidate) => normalizeTitle(candidate) === expected)
  const relevance = titleScore(title.title, page.title)
  if (!titleExact && relevance < 0.55) return reject('Candidate title similarity is below the acceptance threshold.', { relevance, threshold: 0.55, titleExact })

  // Exact catalogue-title/redirect matches are authoritative enough to retain
  // even when Wikipedia's lead omits the words 'film' or 'series'.
  const detectedType = articleKind(page.title, page.extract, '')
  const type = titleExact ? (isSeries ? 'TV series' : 'Movie') : detectedType
  if (!type) return reject('Candidate article could not be classified as a movie or TV series.', { catalogueKind: title.kind, detectedType })
  if (isSeries ? type !== 'TV series' : type !== 'Movie') return reject('Candidate article type conflicts with the catalogue type.', { catalogueKind: title.kind, detectedType: type })

  // A year anywhere in the lead is evidence; the first year mentioned is
  // not necessarily the film's release year.
  const expectedYearPresent = title.release_year === null ||
    (page.title + ' ' + page.extract.slice(0, 5000)).includes(String(title.release_year))
  const yearVerified = title.release_year === null || expectedYearPresent

  reportDebug(onDebug, {
    stage: 'wikipedia.candidate-accepted',
    level: 'info',
    message: 'Wikipedia candidate passed title and type checks.',
    details: { catalogueTitle: title.title, candidateTitle: page.title, titleExact, yearVerified, catalogueYear: title.release_year, candidateYear: releaseYear(page.title, page.extract), relevance, kind: type },
  })
  return {
    found: true,
    pageId: page.pageid,
    pageTitle: page.title,
    summary: page.extract.trim().slice(0, 6000),
    pageUrl: page.fullurl || endpoint.replace('/w/api.php', '/?curid=') + page.pageid,
    kind: type,
    releaseYear: releaseYear(page.title, page.extract),
    titleExact,
    yearVerified,
    relevance,
  }
}

export async function findWikipediaSynopsisForTitle(title: WikipediaCatalogueTitle, onDebug?: WikipediaDebugCallback): Promise<WikipediaSynopsisLookup> {
  const preferredEndpoint = apiFor(title.title)
  const endpoints = preferredEndpoint === 'https://en.wikipedia.org/w/api.php'
    ? [preferredEndpoint]
    : [preferredEndpoint, 'https://en.wikipedia.org/w/api.php']
  const pagesById = new Map<number, { page: SearchPage; endpoint: string }>()
  const failures: string[] = []
  const cleanTitle = title.title.replace(/"/g, '').trim()
  const isSeries = /series|television|tv|miniseries/.test(title.kind.toLowerCase())
  const searchVariants = [
    'intitle:"' + cleanTitle + '"',
    '"' + cleanTitle + '"',
    cleanTitle,
    cleanTitle + ' ' + (isSeries ? 'television series' : 'film'),
    ...(title.release_year ? [cleanTitle + ' ' + title.release_year] : []),
  ]
  reportDebug(onDebug, { stage: 'wikipedia.title-lookup', message: 'Starting exact-title lookup and search fallback.', details: { title: title.title, kind: title.kind, releaseYear: title.release_year, endpoints, searchVariants } })

  for (const endpoint of endpoints) {
    try {
      const direct = await wikipediaApi<{ query?: { pages?: SearchPage[] } }>(endpoint, {
        action: 'query',
        titles: cleanTitle,
        redirects: '1',
        prop: 'info|extracts|pageprops',
        inprop: 'url',
        exintro: '1',
        explaintext: '1',
        exchars: '7000',
        exsectionformat: 'plain',
      }, onDebug)
      const directPages = direct.query?.pages ?? []
      reportDebug(onDebug, { stage: 'wikipedia.direct-lookup', level: directPages.length ? 'info' : 'warn', message: directPages.length ? 'Direct title lookup returned page records.' : 'Direct title lookup returned no page records.', details: { endpoint, requestedTitle: cleanTitle, pageCount: directPages.length, pages: directPages.map((page) => ({ title: page.title, pageId: page.pageid })) } })
      for (const page of directPages) {
        if (typeof page.pageid === 'number' && page.pageid > 0) {
          pagesById.set(page.pageid, { page, endpoint })
        }
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : 'The direct Wikipedia lookup failed.')
    }

    for (const query of searchVariants) {
      try {
        const searched = await searchPagesWithExtracts(endpoint, query, 12, onDebug)
        for (const page of searched) {
          if (typeof page.pageid === 'number' && page.pageid > 0) {
            const previous = pagesById.get(page.pageid)
            if (!previous || (page.extract?.length ?? 0) > (previous.page.extract?.length ?? 0)) {
              pagesById.set(page.pageid, { page, endpoint })
            }
          }
        }
      } catch (error) {
        failures.push(error instanceof Error ? error.message : 'A Wikipedia search variant failed.')
      }
      await new Promise((resolve) => setTimeout(resolve, 180))
    }
  }

  const candidates = [...pagesById.values()].flatMap(({ page, endpoint }) => {
    const candidate = synopsisFromPage(title, page, endpoint, [], onDebug)
    return candidate?.found ? [candidate] : []
  }).sort((a, b) =>
    Number(b.titleExact && b.yearVerified) - Number(a.titleExact && a.yearVerified)
    || Number(b.titleExact) - Number(a.titleExact)
    || Number(b.yearVerified) - Number(a.yearVerified)
    || b.relevance - a.relevance
  )

  if (candidates[0]) {
    reportDebug(onDebug, { stage: 'wikipedia.title-lookup-complete', level: 'info', message: 'A Wikipedia synopsis matched the catalogue title.', details: { title: title.title, matchedPage: candidates[0].pageTitle, titleExact: candidates[0].titleExact, yearVerified: candidates[0].yearVerified, relevance: candidates[0].relevance } })
    return candidates[0]
  }
  if (failures.some((message) => /rate-limit|HTTP 429|HTTP 503/i.test(message))) {
    reportDebug(onDebug, { stage: 'wikipedia.title-lookup-complete', level: 'error', message: 'Wikipedia rate-limited the lookup.', details: { title: title.title, pageCandidates: pagesById.size, failures } })
    return { found: false, reason: 'Wikipedia is temporarily rate-limiting this lookup. It will be retried automatically.' }
  }
  const reason = failures[0] ?? (pagesById.size
    ? 'Wikipedia returned ' + pagesById.size + ' candidate page(s), but none passed the title, article-type, and extract checks. See diagnostic details for rejected candidates.'
    : 'Wikipedia returned no page records for the exact title or its search variants.')
  reportDebug(onDebug, { stage: 'wikipedia.title-lookup-complete', level: 'warn', message: 'No Wikipedia synopsis passed the catalogue matching rules.', details: { title: title.title, pageCandidates: pagesById.size, failures, reason } })
  return { found: false, reason }
}

/**
 * Reconcile a catalogue page in bulk. MediaWiki accepts up to 50 titles in one
 * query, so exact/redirected matches are fetched in groups rather than making
 * several network requests for every single catalogue title. Only misses use
 * the slower title-search fallback.
 */
export async function findWikipediaSynopsesForTitles(
  titles: WikipediaCatalogueTitle[],
  onDebug?: WikipediaDebugCallback,
): Promise<Map<string, WikipediaSynopsisLookup>> {
  const results = new Map<string, WikipediaSynopsisLookup>()
  const languageGroups = new Map<string, WikipediaCatalogueTitle[]>()

  for (const title of titles) {
    const endpoint = apiFor(title.title)
    const group = languageGroups.get(endpoint) ?? []
    group.push(title)
    languageGroups.set(endpoint, group)
  }

  reportDebug(onDebug, { stage: 'wikipedia.bulk-start', message: 'Starting bulk Wikipedia synchronization.', details: { titleCount: titles.length, groups: [...languageGroups.entries()].map(([endpoint, group]) => ({ endpoint, count: group.length })) } })

  for (const [endpoint, languageTitles] of languageGroups) {
    for (let offset = 0; offset < languageTitles.length; offset += 40) {
      const chunk = languageTitles.slice(offset, offset + 40)
      const combinedTitles = chunk.map((title) => title.title.replace(/[|]/g, ' ').trim()).filter(Boolean)
      const unresolved = new Set(chunk.map((title) => title.id))
      const redirectAliases = new Map<string, string[]>()

      try {
        const payload = await wikipediaApi<{
          query?: {
            pages?: SearchPage[]
            normalized?: Array<{ from: string; to: string }>
            redirects?: Array<{ from: string; to: string }>
          }
        }>(endpoint, {
          action: 'query',
          titles: combinedTitles.join('|'),
          redirects: '1',
          prop: 'info|extracts|pageprops',
          inprop: 'url',
          exintro: '1',
          explaintext: '1',
          exchars: '7000',
          exsectionformat: 'plain',
        }, onDebug)
        const bulkPages = payload.query?.pages ?? []
        reportDebug(onDebug, { stage: 'wikipedia.bulk-response', level: bulkPages.length ? 'info' : 'warn', message: bulkPages.length ? 'Bulk exact-title request returned page records.' : 'Bulk exact-title request returned no page records.', details: { endpoint, requestedTitleCount: combinedTitles.length, pageCount: bulkPages.length, pages: bulkPages.slice(0, 60).map((page) => ({ title: page.title, pageId: page.pageid })) } })

        for (const redirect of [...(payload.query?.normalized ?? []), ...(payload.query?.redirects ?? [])]) {
          const aliases = redirectAliases.get(redirect.to) ?? []
          aliases.push(redirect.from)
          redirectAliases.set(redirect.to, aliases)
        }

        const pages = payload.query?.pages ?? []
        for (const title of chunk) {
          const expected = normalizeTitle(title.title)
          const page = pages.find((candidate) =>
            normalizeTitle(candidate.title) === expected
            || (redirectAliases.get(candidate.title) ?? []).some((alias) => normalizeTitle(alias) === expected)
          )
          if (!page) continue
          const candidate = synopsisFromPage(title, page, endpoint, redirectAliases.get(page.title) ?? [], onDebug)
          if (candidate?.found) {
            results.set(title.id, candidate)
            unresolved.delete(title.id)
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'The bulk Wikipedia lookup failed.'
        reportDebug(onDebug, { stage: 'wikipedia.bulk-error', level: 'error', message: 'Bulk exact-title lookup failed; unresolved titles will use individual search.', details: { endpoint, error: message, affectedTitles: chunk.map((title) => title.title) } })
        if (/rate-limit|HTTP 429|HTTP 503/i.test(message)) {
          for (const title of chunk) {
            results.set(title.id, { found: false, reason: 'Wikipedia is temporarily rate-limiting catalogue imports. This title will be retried automatically.' })
          }
          continue
        }
      }

      // Exact bulk lookups are deliberately tried first. Only the misses need
      // search queries, reducing both API traffic and the time the admin page
      // must stay open.
      for (const title of chunk) {
        if (!unresolved.has(title.id)) continue
        reportDebug(onDebug, { stage: 'wikipedia.title-fallback', message: 'Bulk exact lookup did not match this title; starting individual fallback.', details: { title: title.title, kind: title.kind, releaseYear: title.release_year } })
        const fallback = await findWikipediaSynopsisForTitle(title, onDebug)
        results.set(title.id, fallback)
        if (!fallback.found && /temporarily rate-limiting/i.test(fallback.reason)) {
          for (const pending of chunk) {
            if (unresolved.has(pending.id) && !results.has(pending.id)) {
              results.set(pending.id, { found: false, reason: fallback.reason })
            }
          }
          break
        }
        await new Promise((resolve) => setTimeout(resolve, 180))
      }

      if (offset + 40 < languageTitles.length) {
        await new Promise((resolve) => setTimeout(resolve, 350))
      }
    }
  }

  reportDebug(onDebug, {
    stage: 'wikipedia.bulk-complete',
    level: 'info',
    message: 'Bulk Wikipedia synchronization lookup completed.',
    details: { titleCount: titles.length, resultCount: results.size, foundCount: [...results.values()].filter((item) => item.found).length, notFoundCount: [...results.values()].filter((item) => !item.found).length },
  })
  return results
}
