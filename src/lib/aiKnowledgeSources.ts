import { supabase } from './supabase'

export type KnowledgeSourceProvider = 'wikipedia' | 'wikidata' | 'tvmaze' | 'tmdb'
export type KnowledgeSourceHit = {
  id: string
  provider: KnowledgeSourceProvider
  title: string
  description: string
  url: string
  language: 'en' | 'fa'
}

export type KnowledgeSourceSearchResult = {
  hits: KnowledgeSourceHit[]
  errors: string[]
}

export type ImportedKnowledge = {
  content: string
  source_name: string
  source_url: string
  source_license: string
  source_attribution: string
  source_external_id: string
}

function cleanSnippet(value: string) {
  return value.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

async function searchWikipedia(query: string, language: 'en' | 'fa'): Promise<KnowledgeSourceHit[]> {
  const params = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: query,
    srlimit: '5',
    format: 'json',
    origin: '*',
  })
  const response = await fetch('https://' + language + '.wikipedia.org/w/api.php?' + params)
  if (!response.ok) throw new Error('Wikipedia search returned HTTP ' + response.status)
  const payload = await response.json() as {
    query?: { search?: Array<{ pageid: number; title: string; snippet: string }> }
  }

  return (payload.query?.search ?? []).map((item) => {
    const title = item.title
    return {
      id: String(item.pageid),
      provider: 'wikipedia',
      title,
      description: cleanSnippet(item.snippet),
      url: 'https://' + language + '.wikipedia.org/wiki/' + encodeURIComponent(title.replace(/ /g, '_')),
      language,
    }
  })
}


type TmdbSearchPayload = {
  results?: Array<{
    id: string
    title: string
    description: string
    url: string
  }>
  error?: string
}

type TmdbImportPayload = {
  imported?: ImportedKnowledge
  error?: string
}

async function invokeTmdb<T>(body: Record<string, unknown>): Promise<T> {
  if (!supabase) {
    throw new Error('Supabase is not configured for this deployment.')
  }
  const { data, error } = await supabase.functions.invoke('ai-source-search', { body })
  if (error) throw new Error('TMDB: ' + error.message)
  const payload = data as (T & { error?: string }) | null
  if (!payload) throw new Error('TMDB returned an empty response.')
  if (payload.error) throw new Error(payload.error)
  return payload
}

async function searchTmdb(query: string, language: 'en' | 'fa'): Promise<KnowledgeSourceHit[]> {
  const payload = await invokeTmdb<TmdbSearchPayload>({
    action: 'search',
    query,
    language,
  })
  return (payload.results ?? []).map((item) => ({
    id: item.id,
    provider: 'tmdb',
    title: item.title,
    description: item.description,
    url: item.url,
    language,
  }))
}

type TvMazeSearchResult = {
  score: number
  show: {
    id: number
    name: string
    url: string
    summary?: string | null
    genres?: string[]
    premiered?: string | null
    type?: string | null
  }
}

async function searchTvMaze(query: string): Promise<KnowledgeSourceHit[]> {
  const response = await fetch('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(query))
  if (!response.ok) throw new Error('TVmaze search returned HTTP ' + response.status)
  const payload = await response.json() as TvMazeSearchResult[]
  return payload.slice(0, 5).map(({ show }) => ({
    id: String(show.id),
    provider: 'tvmaze',
    title: show.name,
    description: [
      show.summary ? cleanSnippet(show.summary) : '',
      show.genres?.length ? 'Genres: ' + show.genres.join(', ') : '',
      show.premiered ? 'First aired: ' + show.premiered : '',
    ].filter(Boolean).join(' · '),
    url: show.url,
    language: 'en',
  }))
}

async function searchWikidata(query: string, language: 'en' | 'fa'): Promise<KnowledgeSourceHit[]> {
  const params = new URLSearchParams({
    action: 'wbsearchentities',
    search: query,
    language,
    uselang: language,
    type: 'item',
    limit: '5',
    format: 'json',
    origin: '*',
  })
  const response = await fetch('https://www.wikidata.org/w/api.php?' + params)
  if (!response.ok) throw new Error('Wikidata search returned HTTP ' + response.status)
  const payload = await response.json() as {
    search?: Array<{ id: string; label: string; description?: string }>
  }

  return (payload.search ?? []).map((item) => ({
    id: item.id,
    provider: 'wikidata',
    title: item.label,
    description: item.description ?? '',
    url: 'https://www.wikidata.org/wiki/' + encodeURIComponent(item.id),
    language,
  }))
}

export async function searchKnowledgeSources(
  query: string,
  language: 'en' | 'fa',
  options: { includeTvmaze?: boolean } = {},
): Promise<KnowledgeSourceSearchResult> {
  const cleaned = query.trim()
  if (!cleaned) throw new Error('Choose a catalogue title or enter a source-search phrase.')

  const requests: Array<{ provider: string; run: () => Promise<KnowledgeSourceHit[]> }> = [
    { provider: 'Wikipedia', run: () => searchWikipedia(cleaned, language) },
    { provider: 'Wikidata', run: () => searchWikidata(cleaned, language) },
    { provider: 'TMDB', run: () => searchTmdb(cleaned, language) },
  ]
  if (options.includeTvmaze && language === 'en') {
    requests.push({ provider: 'TVmaze', run: () => searchTvMaze(cleaned) })
  }

  const settled = await Promise.allSettled(requests.map((request) => request.run()))
  const hits: KnowledgeSourceHit[] = []
  const errors: string[] = []

  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') hits.push(...result.value)
    else {
      const detail = result.reason instanceof Error
        ? result.reason.message
        : 'Request failed.'
      errors.push(requests[index].provider + ': ' + detail)
    }
  })

  return { hits, errors }
}

type WikidataClaim = {
  mainsnak?: {
    datavalue?: {
      value?: { id?: string; time?: string }
    }
  }
}

type WikidataEntity = {
  labels?: Record<string, { value: string }>
  descriptions?: Record<string, { value: string }>
  claims?: Record<string, WikidataClaim[]>
}

function claimEntityIds(claims: Record<string, WikidataClaim[]> | undefined, property: string) {
  return (claims?.[property] ?? []).flatMap((claim) => {
    const id = claim.mainsnak?.datavalue?.value?.id
    return typeof id === 'string' ? [id] : []
  })
}

async function loadWikidataFacts(hit: KnowledgeSourceHit) {
  const entityParams = new URLSearchParams({
    action: 'wbgetentities',
    ids: hit.id,
    props: 'labels|descriptions|claims',
    languages: 'en|fa',
    format: 'json',
    origin: '*',
  })
  const response = await fetch('https://www.wikidata.org/w/api.php?' + entityParams)
  if (!response.ok) throw new Error('Wikidata entity lookup returned HTTP ' + response.status)
  const payload = await response.json() as { entities?: Record<string, WikidataEntity> }
  const entity = payload.entities?.[hit.id]
  if (!entity) return []

  const claims = entity.claims ?? {}
  const propertyLabels: Array<[string, string, number]> = [
    ['P136', 'Genres', 8],
    ['P57', 'Directors', 5],
    ['P161', 'Cast', 12],
    ['P495', 'Country of origin', 4],
    ['P272', 'Production companies', 5],
    ['P364', 'Original language', 3],
  ]

  const entityIds = [...new Set(propertyLabels.flatMap(([property]) => claimEntityIds(claims, property)))]
  let labels: Record<string, WikidataEntity> = {}
  if (entityIds.length > 0) {
    const labelsParams = new URLSearchParams({
      action: 'wbgetentities',
      ids: entityIds.slice(0, 40).join('|'),
      props: 'labels',
      languages: 'en|fa',
      format: 'json',
      origin: '*',
    })
    const labelsResponse = await fetch('https://www.wikidata.org/w/api.php?' + labelsParams)
    if (labelsResponse.ok) {
      const labelsPayload = await labelsResponse.json() as { entities?: Record<string, WikidataEntity> }
      labels = labelsPayload.entities ?? {}
    }
  }

  const language = hit.language
  const lines: string[] = []
  const title = entity.labels?.[language]?.value ?? entity.labels?.en?.value ?? hit.title
  const description = entity.descriptions?.[language]?.value ?? entity.descriptions?.en?.value
  lines.push('Title: ' + title)
  if (description) lines.push('Description: ' + description)

  for (const [property, label, limit] of propertyLabels) {
    const values = claimEntityIds(claims, property)
      .slice(0, limit)
      .map((id) => labels[id]?.labels?.[language]?.value ?? labels[id]?.labels?.en?.value ?? id)
    if (values.length > 0) lines.push(label + ': ' + [...new Set(values)].join(', '))
  }

  const publicationDates = (claims.P577 ?? []).flatMap((claim) => {
    const time = claim.mainsnak?.datavalue?.value?.time
    return typeof time === 'string' ? [time.replace(/^\+/, '').slice(0, 10)] : []
  })
  if (publicationDates.length > 0) lines.push('Publication date: ' + publicationDates.slice(0, 3).join(', '))

  return lines
}

export async function importKnowledgeSource(hit: KnowledgeSourceHit): Promise<ImportedKnowledge> {
  if (hit.provider === 'tmdb') {
    const payload = await invokeTmdb<TmdbImportPayload>({
      action: 'import',
      sourceId: hit.id,
      language: hit.language,
    })
    if (!payload.imported) throw new Error('TMDB did not return an importable record.')
    return payload.imported
  }

  if (hit.provider === 'tvmaze') {
    const [showResponse, episodesResponse] = await Promise.all([
      fetch('https://api.tvmaze.com/shows/' + encodeURIComponent(hit.id) + '?embed=cast'),
      fetch('https://api.tvmaze.com/shows/' + encodeURIComponent(hit.id) + '/episodes?specials=0'),
    ])
    if (!showResponse.ok) throw new Error('TVmaze show lookup returned HTTP ' + showResponse.status)
    if (!episodesResponse.ok) throw new Error('TVmaze episode lookup returned HTTP ' + episodesResponse.status)

    type TvMazeCast = { person?: { name?: string }; character?: { name?: string } }
    type TvMazeEpisode = {
      name?: string
      season?: number
      number?: number
      airdate?: string
      summary?: string | null
      url?: string
    }
    type TvMazeShow = {
      name?: string
      url?: string
      summary?: string | null
      genres?: string[]
      premiered?: string | null
      ended?: string | null
      language?: string | null
      _embedded?: { cast?: TvMazeCast[] }
    }
    const show = await showResponse.json() as TvMazeShow
    const episodes = await episodesResponse.json() as TvMazeEpisode[]
    const lines = [
      'Series: ' + (show.name ?? hit.title),
      show.summary ? 'Series overview: ' + cleanSnippet(show.summary) : '',
      show.genres?.length ? 'Genres: ' + show.genres.join(', ') : '',
      show.language ? 'Original language: ' + show.language : '',
      show.premiered ? 'First aired: ' + show.premiered : '',
      show.ended ? 'Ended: ' + show.ended : '',
    ].filter(Boolean)

    const cast = (show._embedded?.cast ?? []).slice(0, 30).flatMap((entry) => {
      const person = entry.person?.name
      const character = entry.character?.name
      return person ? [character ? person + ' as ' + character : person] : []
    })
    if (cast.length) lines.push('Cast: ' + cast.join('; '))

    // Limit the first import to 40 episode descriptions. Admin can add
    // individual episode/scene notes later if a series has more episodes.
    for (const episode of episodes.filter((item) => item.summary?.trim()).slice(0, 40)) {
      const episodeName = episode.name || 'Episode'
      const number = episode.season && episode.number
        ? 'S' + String(episode.season).padStart(2, '0') + 'E' + String(episode.number).padStart(2, '0')
        : ''
      const heading = [number, episodeName].filter(Boolean).join(' · ')
      lines.push(heading + (episode.airdate ? ' (' + episode.airdate + ')' : '') + ': ' + cleanSnippet(episode.summary ?? ''))
    }

    return {
      content: lines.join('\n\n'),
      source_name: 'TVmaze',
      source_url: show.url ?? hit.url,
      source_license: 'CC BY-SA (TVmaze API)',
      source_attribution: 'TVmaze, "' + (show.name ?? hit.title) + '", ' + (show.url ?? hit.url) + ' (CC BY-SA).',
      source_external_id: hit.id,
    }
  }

  if (hit.provider === 'wikidata') {
    const facts = await loadWikidataFacts(hit)
    const content = facts.length > 0
      ? facts.join('\n')
      : [hit.title, hit.description ? 'Description: ' + hit.description : '', 'Wikidata entity: ' + hit.id]
          .filter(Boolean).join('\n')

    return {
      content,
      source_name: 'Wikidata',
      source_url: hit.url,
      source_license: 'CC0 1.0',
      source_attribution: 'Wikidata entity ' + hit.id + ' (structured data released under CC0).',
      source_external_id: hit.id,
    }
  }

  const params = new URLSearchParams({
    action: 'query',
    prop: 'extracts',
    titles: hit.title,
    redirects: '1',
    explaintext: '1',
    exsectionformat: 'plain',
    exchars: '12000',
    format: 'json',
    origin: '*',
  })
  const response = await fetch('https://' + hit.language + '.wikipedia.org/w/api.php?' + params)
  if (!response.ok) throw new Error('Wikipedia could not provide this article (HTTP ' + response.status + ').')
  const payload = await response.json() as {
    query?: { pages?: Record<string, { pageid?: number; title?: string; extract?: string }> }
  }
  const page = Object.values(payload.query?.pages ?? {})[0]
  const pageTitle = page?.title ?? hit.title
  const sourceUrl = 'https://' + hit.language + '.wikipedia.org/wiki/' + encodeURIComponent(pageTitle.replace(/ /g, '_'))
  const content = (page?.extract ?? '').trim().slice(0, 12000)
  if (!content) throw new Error('This Wikipedia page does not have a usable article extract.')

  return {
    content,
    source_name: 'Wikipedia',
    source_url: sourceUrl,
    source_license: 'CC BY-SA 4.0',
    source_attribution: 'Wikipedia contributors, "' + pageTitle + '", ' + sourceUrl + ' (CC BY-SA 4.0).',
    source_external_id: hit.language + ':' + hit.id,
  }
}
