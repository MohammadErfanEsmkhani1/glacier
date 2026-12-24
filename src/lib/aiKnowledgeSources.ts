export type KnowledgeSourceProvider = 'wikipedia' | 'wikidata' | 'tvmaze' | 'persian-cinema-json'
export type KnowledgeSourceHit = {
  id: string
  provider: KnowledgeSourceProvider
  title: string
  description: string
  url: string
  language: 'en' | 'fa'
  recordType?: 'movie' | 'actor'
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

function normalized(value: string) {
  return value.normalize('NFKC').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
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

async function searchTvMaze(query: string): Promise<KnowledgeSourceHit[]> {
  const response = await fetch('https://api.tvmaze.com/search/shows?q=' + encodeURIComponent(query))
  if (!response.ok) throw new Error('TVmaze search returned HTTP ' + response.status)
  const payload = await response.json() as Array<{
    score: number
    show: {
      id: number
      name: string
      url: string
      summary?: string | null
      genres?: string[]
      premiered?: string | null
    }
  }>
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

type PersianMovie = {
  name_english?: string
  name_persian?: string
  year?: number
  story?: string
  director?: string
  cast?: string[]
  imdb?: number
  genre?: string[]
  thumbnail?: string
}

type PersianPerson = {
  name_english?: string
  name_persian?: string
  birth_year?: number
  movies?: string[]
  bio?: string
}

const persianCinemaSources = {
  movies: 'https://modos.github.io/persian-cinema-json/top-imdb.json',
  actors: 'https://modos.github.io/persian-cinema-json/actor.json',
  actresses: 'https://modos.github.io/persian-cinema-json/actress.json',
}
const persianCinemaRepository = 'https://github.com/modos/persian-cinema-json'

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Source returned HTTP ' + response.status)
  return await response.json() as T
}

async function searchPersianCinemaJson(query: string): Promise<KnowledgeSourceHit[]> {
  const needle = normalized(query)
  if (!needle) return []
  const [moviesResult, actorsResult, actressesResult] = await Promise.allSettled([
    getJson<PersianMovie[]>(persianCinemaSources.movies),
    getJson<PersianPerson[]>(persianCinemaSources.actors),
    getJson<PersianPerson[]>(persianCinemaSources.actresses),
  ])
  const movieHits = moviesResult.status === 'fulfilled'
    ? moviesResult.value.filter((item) => [item.name_english ?? '', item.name_persian ?? ''].some((name) => normalized(name).includes(needle) || needle.includes(normalized(name))))
      .slice(0, 5)
      .map((item) => ({
        id: 'movie:' + normalized(item.name_english ?? item.name_persian ?? '') + ':' + String(item.year ?? ''),
        provider: 'persian-cinema-json' as const,
        recordType: 'movie' as const,
        title: item.name_english || item.name_persian || 'Untitled movie',
        description: [
          item.name_persian ? item.name_persian : '',
          item.year ? String(item.year) : '',
          item.genre?.join(', ') ?? '',
          item.story ? cleanSnippet(item.story).slice(0, 320) : '',
        ].filter(Boolean).join(' · '),
        url: persianCinemaSources.movies,
        language: 'fa' as const,
      }))
    : []
  const actorSources = [
    ...(actorsResult.status === 'fulfilled' ? actorsResult.value.map((item) => ({ item, source: 'actor' as const })) : []),
    ...(actressesResult.status === 'fulfilled' ? actressesResult.value.map((item) => ({ item, source: 'actress' as const })) : []),
  ]
  const actorHits = actorSources.filter(({ item }) => {
    const nameMatch = [item.name_english ?? '', item.name_persian ?? ''].some((name) => normalized(name).includes(needle))
    const filmMatch = (item.movies ?? []).some((movie) => normalized(movie).includes(needle) || needle.includes(normalized(movie)))
    return nameMatch || filmMatch
  }).slice(0, 5).map(({ item, source }) => ({
    id: source + ':' + normalized(item.name_english ?? item.name_persian ?? ''),
    provider: 'persian-cinema-json' as const,
    recordType: 'actor' as const,
    title: item.name_english || item.name_persian || 'Untitled performer',
    description: [
      item.name_persian ?? '',
      item.birth_year ? 'Born ' + item.birth_year : '',
      (item.movies ?? []).slice(0, 5).join(', '),
    ].filter(Boolean).join(' · '),
    url: persianCinemaSources[source === 'actor' ? 'actors' : 'actresses'],
    language: 'fa' as const,
  }))
  const failures = [moviesResult, actorsResult, actressesResult].filter((result) => result.status === 'rejected')
  if (movieHits.length === 0 && actorHits.length === 0 && failures.length === 3) {
    throw new Error('Persian Cinema JSON could not be reached.')
  }
  return [...movieHits, ...actorHits]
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
  ]
  if (language === 'fa') {
    requests.push({ provider: 'Persian Cinema JSON', run: () => searchPersianCinemaJson(cleaned) })
  }
  if (options.includeTvmaze && language === 'en') {
    requests.push({ provider: 'TVmaze', run: () => searchTvMaze(cleaned) })
  }

  const settled = await Promise.allSettled(requests.map((request) => request.run()))
  const hits: KnowledgeSourceHit[] = []
  const errors: string[] = []

  settled.forEach((result, index) => {
    if (result.status === 'fulfilled') hits.push(...result.value)
    else {
      const detail = result.reason instanceof Error ? result.reason.message : 'Request failed.'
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

async function importPersianCinemaJson(hit: KnowledgeSourceHit): Promise<ImportedKnowledge> {
  const parts = hit.id.split(':')
  const type = parts[0]
  const targetId = parts.slice(1).join(':')
  let content = ''
  let sourceUrl = hit.url
  if (type === 'movie') {
    const movies = await getJson<PersianMovie[]>(persianCinemaSources.movies)
    const movie = movies.find((item) => normalized(item.name_english ?? item.name_persian ?? '') === targetId.split(':')[0]
      && String(item.year ?? '') === (parts[2] ?? ''))
    if (!movie) throw new Error('The Persian Cinema JSON movie record is no longer available.')
    content = [
      'English title: ' + (movie.name_english ?? ''),
      'Persian title: ' + (movie.name_persian ?? ''),
      movie.year ? 'Release year: ' + movie.year : '',
      movie.genre?.length ? 'Genres: ' + movie.genre.join(', ') : '',
      movie.director ? 'Director: ' + movie.director : '',
      movie.cast?.length ? 'Cast: ' + movie.cast.join(', ') : '',
      typeof movie.imdb === 'number' ? 'IMDb rating shown by source: ' + movie.imdb : '',
      movie.story ? 'Persian synopsis: ' + cleanSnippet(movie.story) : '',
    ].filter(Boolean).join('\n')
  } else if (type === 'actor' || type === 'actress') {
    const endpoint = type === 'actor' ? persianCinemaSources.actors : persianCinemaSources.actresses
    const people = await getJson<PersianPerson[]>(endpoint)
    const person = people.find((item) => normalized(item.name_english ?? item.name_persian ?? '') === targetId)
    if (!person) throw new Error('The Persian Cinema JSON performer record is no longer available.')
    content = [
      'Performer: ' + (person.name_english ?? ''),
      'Persian name: ' + (person.name_persian ?? ''),
      person.birth_year ? 'Birth year: ' + person.birth_year : '',
      person.movies?.length ? 'Filmography: ' + person.movies.join(', ') : '',
      person.bio ? 'Persian biography: ' + cleanSnippet(person.bio) : '',
    ].filter(Boolean).join('\n')
  } else {
    throw new Error('This Persian Cinema JSON record type is not supported.')
  }

  return {
    content,
    source_name: 'Persian Cinema JSON',
    source_url: sourceUrl,
    source_license: 'Repository README states non-commercial use; upstream content permissions are not independently documented. Review before approval.',
    source_attribution: 'Persian Cinema JSON project (modos/persian-cinema-json). Its README lists Salam Cinema and Up TV as sources.',
    source_external_id: hit.id,
  }
}

type TvMazeCast = { person?: { name?: string }; character?: { name?: string } }
type TvMazeEpisode = {
  name?: string
  season?: number
  number?: number
  airdate?: string
  summary?: string | null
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

export async function importKnowledgeSource(hit: KnowledgeSourceHit): Promise<ImportedKnowledge> {
  if (hit.provider === 'persian-cinema-json') return importPersianCinemaJson(hit)

  if (hit.provider === 'tvmaze') {
    const [showResponse, episodesResponse] = await Promise.all([
      fetch('https://api.tvmaze.com/shows/' + encodeURIComponent(hit.id) + '?embed=cast'),
      fetch('https://api.tvmaze.com/shows/' + encodeURIComponent(hit.id) + '/episodes?specials=0'),
    ])
    if (!showResponse.ok) throw new Error('TVmaze show lookup returned HTTP ' + showResponse.status)
    if (!episodesResponse.ok) throw new Error('TVmaze episode lookup returned HTTP ' + episodesResponse.status)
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
