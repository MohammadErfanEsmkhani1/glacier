export type KnowledgeSourceProvider = 'wikipedia' | 'wikidata'
export type KnowledgeSourceHit = {
  id: string
  provider: KnowledgeSourceProvider
  title: string
  description: string
  url: string
  language: 'en' | 'fa'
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

export async function searchKnowledgeSources(query: string, language: 'en' | 'fa') {
  const cleaned = query.trim()
  if (!cleaned) throw new Error('Choose a catalogue title or enter a source-search phrase.')

  const settled = await Promise.allSettled([
    searchWikipedia(cleaned, language),
    searchWikidata(cleaned, language),
  ])
  const results: KnowledgeSourceHit[] = []
  const errors: string[] = []

  for (const result of settled) {
    if (result.status === 'fulfilled') results.push(...result.value)
    else errors.push(result.reason instanceof Error ? result.reason.message : 'A knowledge source could not be reached.')
  }

  if (results.length === 0 && errors.length > 0) {
    throw new Error(errors.join(' · '))
  }

  return results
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

  const endpoint = 'https://' + hit.language + '.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(hit.title.replace(/ /g, '_'))
  const response = await fetch(endpoint, { headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error('Wikipedia could not provide this article summary (HTTP ' + response.status + ').')
  const summary = await response.json() as { title?: string; description?: string; extract?: string; content_urls?: { desktop?: { page?: string } } }
  const pageTitle = summary.title ?? hit.title
  const sourceUrl = summary.content_urls?.desktop?.page ?? hit.url
  const content = [summary.description, summary.extract].filter((part) => Boolean(part?.trim())).join('\n\n')
  if (!content.trim()) throw new Error('This Wikipedia page does not have a usable summary.')

  return {
    content,
    source_name: 'Wikipedia',
    source_url: sourceUrl,
    source_license: 'CC BY-SA 4.0',
    source_attribution: 'Wikipedia contributors, "' + pageTitle + '", ' + sourceUrl + ' (CC BY-SA 4.0).',
    source_external_id: hit.language + ':' + hit.id,
  }
}
