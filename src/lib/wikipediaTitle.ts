export type WikipediaTitleSearchItem = {
  pageId: number
  title: string
  language: 'en' | 'fa'
  description: string
  url: string
}

export type WikipediaTitleDetails = {
  title: string
  persianTitle: string
  kind: 'movie' | 'series'
  year: number
  genre: string
  persianGenre: string
  short_description: string
  full_description: string
  persianShortDescription: string
  persianFullDescription: string
  poster_url: string | null
  directorNames: string[]
  actorNames: string[]
}

type WikipediaSearchPayload = {
  query?: {
    search?: Array<{ pageid: number; title: string; snippet?: string }>
  }
}

type WikipediaPage = {
  pageid?: number
  title?: string
  extract?: string
  pageprops?: { wikibase_item?: string }
  langlinks?: Array<{ lang: string; title: string }>
}

type WikidataClaim = {
  mainsnak?: {
    datavalue?: {
      value?: { id?: string; time?: string } | string
    }
  }
}

type WikidataEntity = {
  labels?: Record<string, { value: string }>
  descriptions?: Record<string, { value: string }>
  claims?: Record<string, WikidataClaim[]>
  sitelinks?: Record<string, { title?: string }>
}

function cleanText(value: string) {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#160;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function requestJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Wikipedia lookup returned HTTP ' + response.status)
  return await response.json() as T
}

async function searchLanguage(query: string, language: 'en' | 'fa') {
  const params = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: query,
    srnamespace: '0',
    srlimit: '7',
    format: 'json',
    origin: '*',
  })
  const payload = await requestJson<WikipediaSearchPayload>('https://' + language + '.wikipedia.org/w/api.php?' + params)
  return (payload.query?.search ?? []).map((item) => ({
    pageId: item.pageid,
    title: item.title,
    language,
    description: cleanText(item.snippet ?? ''),
    url: 'https://' + language + '.wikipedia.org/wiki/' + encodeURIComponent(item.title.replace(/ /g, '_')),
  }))
}

export async function searchWikipediaTitleCatalog(query: string): Promise<WikipediaTitleSearchItem[]> {
  const cleaned = query.trim()
  if (!cleaned) return []
  const results = await Promise.allSettled([
    searchLanguage(cleaned, 'en'),
    searchLanguage(cleaned, 'fa'),
  ])
  const successful = results.flatMap((result) => result.status === 'fulfilled' ? result.value : [])
  if (successful.length === 0) {
    const failure = results.find((result) => result.status === 'rejected')
    throw new Error(failure?.status === 'rejected' && failure.reason instanceof Error
      ? failure.reason.message
      : 'Wikipedia could not be reached. Please try again.')
  }
  return successful
}

function claimIds(claims: Record<string, WikidataClaim[]> | undefined, property: string, limit = 20) {
  return (claims?.[property] ?? []).flatMap((claim) => {
    const value = claim.mainsnak?.datavalue?.value
    return value && typeof value === 'object' && typeof value.id === 'string' ? [value.id] : []
  }).slice(0, limit)
}

function claimString(claims: Record<string, WikidataClaim[]> | undefined, property: string) {
  const value = claims?.[property]?.[0]?.mainsnak?.datavalue?.value
  return typeof value === 'string' ? value : ''
}

function claimTime(claims: Record<string, WikidataClaim[]> | undefined, property: string) {
  const value = claims?.[property]?.[0]?.mainsnak?.datavalue?.value
  return value && typeof value === 'object' && typeof value.time === 'string' ? value.time : ''
}

async function getWikipediaPage(language: 'en' | 'fa', titleOrId: string, byPageId = false) {
  const params = new URLSearchParams({
    action: 'query',
    prop: 'extracts|pageprops|langlinks',
    [byPageId ? 'pageids' : 'titles']: titleOrId,
    explaintext: '1',
    exchars: '7000',
    exsectionformat: 'plain',
    lllang: language === 'en' ? 'fa' : 'en',
    lllimit: '1',
    redirects: '1',
    format: 'json',
    origin: '*',
  })
  const payload = await requestJson<{ query?: { pages?: Record<string, WikipediaPage> } }>(
    'https://' + language + '.wikipedia.org/w/api.php?' + params,
  )
  return Object.values(payload.query?.pages ?? {})[0] ?? null
}

async function getWikidataEntity(id: string) {
  const params = new URLSearchParams({
    action: 'wbgetentities',
    ids: id,
    props: 'labels|descriptions|claims|sitelinks',
    languages: 'en|fa',
    format: 'json',
    origin: '*',
  })
  const payload = await requestJson<{ entities?: Record<string, WikidataEntity> }>(
    'https://www.wikidata.org/w/api.php?' + params,
  )
  return payload.entities?.[id] ?? null
}

async function getEntityLabels(ids: string[]) {
  if (ids.length === 0) return {} as Record<string, WikidataEntity>
  const params = new URLSearchParams({
    action: 'wbgetentities',
    ids: [...new Set(ids)].slice(0, 40).join('|'),
    props: 'labels',
    languages: 'en|fa',
    format: 'json',
    origin: '*',
  })
  const payload = await requestJson<{ entities?: Record<string, WikidataEntity> }>(
    'https://www.wikidata.org/w/api.php?' + params,
  )
  return payload.entities ?? {}
}

async function getExtract(language: 'en' | 'fa', title: string | undefined, fallback: string) {
  if (!title) return fallback
  try {
    const page = await getWikipediaPage(language, title)
    return (page?.extract ?? '').trim() || fallback
  } catch {
    return fallback
  }
}

function shortText(value: string) {
  const text = value.trim()
  if (!text) return ''
  const firstParagraph = text.split(/\n\s*\n/)[0] ?? text
  return firstParagraph.length > 280 ? firstParagraph.slice(0, 277).trimEnd() + '…' : firstParagraph
}

export async function fetchWikipediaTitleDetails(item: WikipediaTitleSearchItem): Promise<WikipediaTitleDetails> {
  const selectedPage = await getWikipediaPage(item.language, String(item.pageId), true)
  if (!selectedPage) throw new Error('The selected Wikipedia page could not be loaded.')

  let entity: WikidataEntity | null = null
  const wikidataId = selectedPage.pageprops?.wikibase_item
  if (wikidataId) {
    try {
      entity = await getWikidataEntity(wikidataId)
    } catch {
      // The article extracts can still prefill the form when Wikidata is unavailable.
    }
  }

  const englishPageTitle = entity?.sitelinks?.enwiki?.title
    ?? (item.language === 'en' ? selectedPage.title : selectedPage.langlinks?.find((link) => link.lang === 'en')?.title)
  const persianPageTitle = entity?.sitelinks?.fawiki?.title
    ?? (item.language === 'fa' ? selectedPage.title : selectedPage.langlinks?.find((link) => link.lang === 'fa')?.title)

  const [englishExtract, persianExtract] = await Promise.all([
    item.language === 'en' && englishPageTitle === selectedPage.title
      ? Promise.resolve((selectedPage.extract ?? '').trim())
      : getExtract('en', englishPageTitle, ''),
    item.language === 'fa' && persianPageTitle === selectedPage.title
      ? Promise.resolve((selectedPage.extract ?? '').trim())
      : getExtract('fa', persianPageTitle, ''),
  ])

  const claims = entity?.claims ?? {}
  const directorIds = claimIds(claims, 'P57', 5)
  const actorIds = claimIds(claims, 'P161', 15)
  const genreIds = claimIds(claims, 'P136', 8)
  const instanceIds = claimIds(claims, 'P31', 8)
  let labels: Record<string, WikidataEntity> = {}
  try {
    labels = await getEntityLabels([...directorIds, ...actorIds, ...genreIds, ...instanceIds])
  } catch {
    // Missing labels do not block title creation.
  }

  const getLabels = (ids: string[], language: 'en' | 'fa' = 'en') => ids.map((id) => {
    const localized = labels[id]?.labels?.[language]?.value
    return localized ?? (language === 'en' ? labels[id]?.labels?.fa?.value : undefined) ?? ''
  }).filter(Boolean)
  const englishLabel = entity?.labels?.en?.value ?? englishPageTitle ?? (item.language === 'en' ? selectedPage.title : '')
  const persianLabel = entity?.labels?.fa?.value ?? persianPageTitle ?? (item.language === 'fa' ? selectedPage.title : '')
  const englishDescription = entity?.descriptions?.en?.value ?? ''
  const persianDescription = entity?.descriptions?.fa?.value ?? ''
  const englishFull = englishExtract || englishDescription
  const persianFull = persianExtract || persianDescription
  const date = claimTime(claims, 'P577') || claimTime(claims, 'P580') || claimTime(claims, 'P571')
  const parsedYear = Number(date.match(/[+-](\d{4})/)?.[1] ?? '')
  const isSeries = instanceIds.some((id) => ['Q5398426', 'Q15416', 'Q21191270'].includes(id))
  const imageName = claimString(claims, 'P18')
  const posterUrl = imageName
    ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(imageName) + '?width=700'
    : null

  return {
    title: englishLabel || englishPageTitle || (item.language === 'en' ? selectedPage.title ?? item.title : ''),
    persianTitle: persianLabel || persianPageTitle || '',
    kind: isSeries ? 'series' : 'movie',
    year: Number.isFinite(parsedYear) && parsedYear >= 1888 && parsedYear <= 2200 ? parsedYear : new Date().getFullYear(),
    genre: getLabels(genreIds, 'en').join(' · '),
    persianGenre: genreIds.map((id) => labels[id]?.labels?.fa?.value ?? labels[id]?.labels?.en?.value ?? '').filter(Boolean).join(' · '),
    short_description: shortText(englishFull),
    full_description: englishFull,
    persianShortDescription: shortText(persianFull),
    persianFullDescription: persianFull,
    poster_url: posterUrl,
    directorNames: getLabels(directorIds),
    actorNames: getLabels(actorIds),
  }
}
