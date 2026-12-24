import { supabase } from './supabase'
import { embedQuery, AI_EMBEDDING_MODEL } from './aiEmbeddings'
import { expandPersianSearchQuery } from './persianSearchExpansion'

export type AiSearchResult = {
  document_id: string
  title_id: string
  title: string
  slug: string
  kind: 'movie' | 'series'
  release_year: number | null
  genre: string
  short_description: string
  poster_url: string | null
  document_type: string
  document_title: string
  content: string
  matched_excerpt: string
  language_code: string
  source_name: string
  source_url: string | null
  source_license: string
  source_attribution: string
  similarity: number
}

export type AiRecommendation = {
  title_id: string
  title: string
  slug: string
  kind: 'movie' | 'series'
  release_year: number | null
  genre: string
  short_description: string
  poster_url: string | null
  similarity: number
}

export async function searchAiTitles(query: string): Promise<{
  results: AiSearchResult[]
  mode: 'semantic' | 'keyword'
  modelError?: string
}> {
  if (!supabase) throw new Error('Supabase is not configured for this deployment.')

  let embedding: number[] | null = null
  let modelError = ''
  let synonymEmbedding: number[] | null = null
  const persianExpansion = expandPersianSearchQuery(query)
  try {
    embedding = await embedQuery(query)
  } catch (error) {
    modelError = error instanceof Error ? error.message : 'The local embedding model could not start.'
  }

  // Keep the original query embedding untouched. Persian synonyms are an
  // additional, lower-weight retrieval signal, not a rewrite of the query.
  if (embedding && persianExpansion) {
    try {
      synonymEmbedding = await embedQuery(persianExpansion.synonymEmbeddingText)
    } catch (error) {
      console.info('Persian synonym embedding unavailable; keeping lexical expansion only:', error)
    }
  }

  const { data, error } = await supabase.rpc('search_ai_title_documents', {
    p_query_embedding: embedding ? '[' + embedding.join(',') + ']' : null,
    p_query_text: query,
    p_synonym_query_text: persianExpansion?.synonymQueryText ?? '',
    p_synonym_embedding: synonymEmbedding ? '[' + synonymEmbedding.join(',') + ']' : null,
    p_match_count: 16,
  })

  if (error) {
    const missingFunction = error.code === 'PGRST202' || error.code === '42883'
    throw new Error(missingFunction
      ? 'The AI Discovery database migration has not been applied yet. Apply the SQL file from supabase/migrations first.'
      : error.message)
  }

  return {
    results: (data ?? []) as AiSearchResult[],
    mode: embedding ? 'semantic' : 'keyword',
    ...(modelError ? { modelError } : {}),
  }
}

export async function getAiRecommendations(seedTitleIds: string[], excludedTitleIds: string[]) {
  if (!supabase) throw new Error('Supabase is not configured for this deployment.')
  if (seedTitleIds.length === 0) return [] as AiRecommendation[]

  const { data, error } = await supabase.rpc('recommend_ai_titles', {
    p_seed_title_ids: seedTitleIds,
    p_excluded_title_ids: excludedTitleIds,
    p_match_count: 12,
  })

  if (error) {
    const missingFunction = error.code === 'PGRST202' || error.code === '42883'
    throw new Error(missingFunction
      ? 'Apply the AI Discovery SQL migration before using personalized recommendations.'
      : error.message)
  }
  return (data ?? []) as AiRecommendation[]
}

export { AI_EMBEDDING_MODEL }
