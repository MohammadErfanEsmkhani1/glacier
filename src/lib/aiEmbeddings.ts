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

function splitIntoChunks(value: string, maximumCharacters: number) {
  const paragraphs = value.split(/\n{2,}/)
  const chunks: string[] = []
  let current = ''

  for (const paragraph of paragraphs) {
    const cleaned = paragraph.trim()
    if (!cleaned) continue

    // Hard-split unusually long paragraphs so no chunk exceeds the token budget.
    for (let offset = 0; offset < cleaned.length; offset += maximumCharacters) {
      const part = cleaned.slice(offset, offset + maximumCharacters)
      if (!current) {
        current = part
      } else if (current.length + part.length + 2 <= maximumCharacters) {
        current += '\n\n' + part
      } else {
        chunks.push(current)
        current = part
      }
    }
  }

  if (current) chunks.push(current)
  return chunks
}

async function embedChunk(text: string, prefix: 'query' | 'passage') {
  const extractor = await getExtractor()
  const tensor = await extractor(prefix + ': ' + text, {
    pooling: 'mean',
    normalize: true,
  })
  return vectorFromTensor(tensor.tolist())
}

async function embed(text: string, prefix: 'query' | 'passage') {
  const cleaned = text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
  if (!cleaned) throw new Error('Enter some text before generating an embedding.')

  if (prefix === 'query') {
    // Queries should stay short and focused; long input is clipped before inference.
    return embedChunk(cleaned.slice(0, 1800), prefix)
  }

  // Embed multiple chunks for longer Wikipedia/episode imports rather than
  // silently representing only the first part of a long document.
  const chunks = splitIntoChunks(cleaned.slice(0, 18000), 1500)
  if (chunks.length === 0) throw new Error('Enter some text before generating an embedding.')

  const combined = Array<number>(AI_EMBEDDING_DIMENSIONS).fill(0)
  // Process sequentially to limit peak memory on lower-powered devices.
  for (const chunk of chunks) {
    const vector = await embedChunk(chunk, prefix)
    for (let index = 0; index < combined.length; index += 1) {
      combined[index] += vector[index] / chunks.length
    }
  }

  // Re-normalize the mean vector so cosine similarity remains comparable.
  const magnitude = Math.sqrt(combined.reduce((sum, value) => sum + value * value, 0))
  if (!Number.isFinite(magnitude) || magnitude === 0) {
    throw new Error('The embedding model returned an empty document vector.')
  }
  return combined.map((value) => value / magnitude)
}

export function embedQuery(text: string) {
  return embed(text, 'query')
}

export function embedDocument(text: string) {
  return embed(text, 'passage')
}
