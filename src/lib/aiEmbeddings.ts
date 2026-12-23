export const AI_EMBEDDING_MODEL = 'Xenova/multilingual-e5-small'
export const AI_EMBEDDING_DIMENSIONS = 384

// Loaded only when a visitor searches or an administrator indexes a document.
// Keeping this import remote avoids adding a large ML runtime to the initial app bundle.
const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1'

type TensorLike = { tolist: () => unknown }
type EmbeddingExtractor = (
  text: string,
  options: { pooling: 'mean'; normalize: true },
) => Promise<TensorLike>

type TransformersModule = {
  pipeline: (
    task: 'feature-extraction',
    model: string,
    options: { dtype: 'q8' },
  ) => Promise<EmbeddingExtractor>
}

let extractorPromise: Promise<EmbeddingExtractor> | null = null

async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      // @vite-ignore keeps this URL import external to the Vite build.
      const loaded = await import(/* @vite-ignore */ TRANSFORMERS_CDN) as TransformersModule
      if (typeof loaded.pipeline !== 'function') {
        throw new Error('The browser embedding library could not be loaded.')
      }
      return loaded.pipeline('feature-extraction', AI_EMBEDDING_MODEL, { dtype: 'q8' })
    })().catch((error: unknown) => {
      extractorPromise = null
      throw error
    })
  }
  return extractorPromise
}

function vectorFromTensor(value: unknown): number[] {
  if (!Array.isArray(value) || !Array.isArray(value[0])) {
    throw new Error('The embedding model returned an unexpected tensor shape.')
  }

  const first = value[0] as unknown[]
  const vector = Array.isArray(first[0]) ? first[0] : first
  if (
    !Array.isArray(vector)
    || vector.length !== AI_EMBEDDING_DIMENSIONS
    || vector.some((item) => typeof item !== 'number' || !Number.isFinite(item))
  ) {
    throw new Error('The embedding model returned an invalid vector.')
  }

  return vector as number[]
}

async function embed(text: string, prefix: 'query' | 'passage') {
  const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 5000)
  if (!cleaned) throw new Error('Enter some text before generating an embedding.')

  const extractor = await getExtractor()
  // E5 models distinguish search queries from indexed passages using these prefixes.
  const tensor = await extractor(prefix + ': ' + cleaned, {
    pooling: 'mean',
    normalize: true,
  })
  return vectorFromTensor(tensor.tolist())
}

export function embedQuery(text: string) {
  return embed(text, 'query')
}

export function embedDocument(text: string) {
  return embed(text, 'passage')
}
