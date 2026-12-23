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

export async function importKnowledgeSource(hit: KnowledgeSourceHit): Promise<ImportedKnowledge> {
  if (hit.provider === 'wikidata') {
    const content = [
      hit.title,
      hit.description ? 'Description: ' + hit.description : '',
      'Wikidata entity: ' + hit.id,
    ].filter(Boolean).join('\n')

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
