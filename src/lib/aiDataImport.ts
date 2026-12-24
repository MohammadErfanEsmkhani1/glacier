export type ImportedSourceRecord = {
  titleEnglish: string
  titlePersian: string
  year: number | null
  kind: 'movie' | 'series' | null
  synopsisEnglish: string
  synopsisPersian: string
  genre: string
  director: string
  cast: string
  runtime: string
  rating: string
  sourceUrl: string
  externalId: string
  language: 'en' | 'fa'
}

export type ImportedKnowledgeDraft = {
  document_type: 'plot' | 'overview' | 'cast'
  document_title: string
  content: string
  language_code: 'en' | 'fa'
  source_name: string
  source_url: string | null
  source_license: string
  source_attribution: string
  source_external_id: string
}

type SheetJsApi = {
  read: (data: ArrayBuffer, options: { type: 'array' }) => {
    SheetNames: string[]
    Sheets: Record<string, unknown>
  }
  utils: {
    sheet_to_json: (sheet: unknown, options: { defval: string; raw: boolean }) => Record<string, unknown>[]
  }
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(', ')
  if (value && typeof value === 'object') {
    const item = value as Record<string, unknown>
    return asText(item.name ?? item.title ?? item.value ?? '')
  }
  return ''
}

function keyOf(value: string) {
  return value
    .normalize('NFKC')
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u200f\u200e]/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

function getField(row: Record<string, unknown>, aliases: string[]) {
  const entries = Object.entries(row)
  for (const alias of aliases) {
    const target = keyOf(alias)
    const match = entries.find(([key]) => keyOf(key) === target)
    if (match) {
      const value = asText(match[1])
      if (value) return value
    }
  }
  return ''
}

function detectLanguage(text: string): 'en' | 'fa' {
  return /[\u0600-\u06ff]/.test(text) ? 'fa' : 'en'
}

function parseYear(value: string): number | null {
  const match = value.match(/(?:18|19|20|21)\d{2}/)
  return match ? Number(match[0]) : null
}

function rowsFromJson(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
  }
  if (!value || typeof value !== 'object') throw new Error('The JSON file must contain an object or an array of records.')
  const record = value as Record<string, unknown>
  for (const key of ['results', 'data', 'items', 'records', 'movies', 'titles']) {
    if (Array.isArray(record[key])) return rowsFromJson(record[key])
  }
  return [record]
}

function parseCsv(text: string): Record<string, unknown>[] {
  const cleaned = text.replace(/^\uFEFF/, '')
  const firstLine = cleaned.split(/\r?\n/, 1)[0] ?? ''
  const commaCount = (firstLine.match(/,/g) ?? []).length
  const semicolonCount = (firstLine.match(/;/g) ?? []).length
  const tabCount = (firstLine.match(/\t/g) ?? []).length
  const delimiter = tabCount > commaCount && tabCount > semicolonCount ? '\t' : semicolonCount > commaCount ? ';' : ','

  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let quoted = false
  for (let index = 0; index < cleaned.length; index += 1) {
    const char = cleaned[index]
    if (char === '"') {
      if (quoted && cleaned[index + 1] === '"') {
        currentCell += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (char === delimiter && !quoted) {
      currentRow.push(currentCell)
      currentCell = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && cleaned[index + 1] === '\n') index += 1
      currentRow.push(currentCell)
      if (currentRow.some((cell) => cell.trim())) rows.push(currentRow)
      currentRow = []
      currentCell = ''
    } else {
      currentCell += char
    }
  }
  currentRow.push(currentCell)
  if (currentRow.some((cell) => cell.trim())) rows.push(currentRow)
  if (rows.length < 2) throw new Error('The CSV needs a header row and at least one data row.')

  const headers = rows[0].map((header, index) => header.trim() || 'column_' + (index + 1))
  return rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] ?? ''])))
}

async function parseExcel(file: File): Promise<Record<string, unknown>[]> {
  const url = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs'
  const xlsx = await import(/* @vite-ignore */ url) as SheetJsApi
  const workbook = xlsx.read(await file.arrayBuffer(), { type: 'array' })
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error('The Excel workbook does not contain a worksheet.')
  return xlsx.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: '', raw: false })
}


function parseCmuNames(value: string): string {
  return [...value.matchAll(/:([^,}]+)/g)]
    .map((match) => match[1].replace(/^["']|["']$/g, '').trim())
    .filter(Boolean)
    .join(', ')
}

export async function parseCmuCorpusFiles(files: File[]): Promise<Record<string, unknown>[]> {
  const findFile = (part: string) => files.find((file) => file.name.toLowerCase().includes(part))
  const metadataFile = findFile('movie.metadata')
  const plotsFile = findFile('plot_summaries')
  const charactersFile = findFile('character.metadata')
  if (!metadataFile || !plotsFile) {
    throw new Error('Select both movie.metadata.tsv and plot_summaries.txt from the extracted CMU archive. character.metadata.tsv is optional.')
  }

  const [metadataText, plotsText, charactersText] = await Promise.all([
    metadataFile.text(),
    plotsFile.text(),
    charactersFile?.text() ?? Promise.resolve(''),
  ])
  const plotByMovie = new Map<string, string>()
  for (const line of plotsText.split(/\r?\n/)) {
    if (!line) continue
    const firstTab = line.indexOf('\t')
    const secondTab = firstTab < 0 ? -1 : line.indexOf('\t', firstTab + 1)
    if (firstTab < 0 || secondTab < 0) continue
    const movieId = line.slice(0, firstTab).trim()
    const plot = line.slice(secondTab + 1).trim()
    if (movieId && plot) plotByMovie.set(movieId, plot)
  }

  const castByMovie = new Map<string, Set<string>>()
  for (const line of charactersText.split(/\r?\n/)) {
    if (!line) continue
    const columns = line.split('\t')
    const movieId = columns[0]?.trim()
    const character = columns[2]?.trim()
    const actor = columns[7]?.trim()
    if (!movieId || (!character && !actor)) continue
    const credit = actor && character ? actor + ' as ' + character : actor || character
    const credits = castByMovie.get(movieId) ?? new Set<string>()
    credits.add(credit)
    castByMovie.set(movieId, credits)
  }

  const records: Record<string, unknown>[] = []
  for (const line of metadataText.split(/\r?\n/)) {
    if (!line) continue
    const columns = line.split('\t')
    const movieId = columns[0]?.trim()
    const title = columns[2]?.trim()
    const plot = movieId ? plotByMovie.get(movieId) : ''
    if (!movieId || !title || !plot) continue
    records.push({
      title,
      year: columns[3] ?? '',
      kind: 'movie',
      runtime: columns[5] ?? '',
      genre: parseCmuNames(columns[8] ?? ''),
      cast: [...(castByMovie.get(movieId) ?? [])].join('; '),
      plot,
      source_url: 'https://en.wikipedia.org/?curid=' + movieId,
      external_id: 'cmu-wikipedia-' + movieId,
    })
  }
  if (records.length === 0) throw new Error('No matching movie metadata and plot summaries were found in the selected CMU files.')
  return records.slice(0, 50000)
}

export async function parseKnowledgeFile(file: File): Promise<Record<string, unknown>[]> {
  if (file.size > 150 * 1024 * 1024) throw new Error('Please use a file smaller than 150 MB.')
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (extension === 'json') return rowsFromJson(JSON.parse(await file.text()) as unknown)
  if (extension === 'csv' || extension === 'tsv' || extension === 'txt') return parseCsv(await file.text())
  if (extension === 'xlsx' || extension === 'xls') return parseExcel(file)
  throw new Error('Supported formats are CSV, TSV, JSON, XLSX and XLS.')
}

export function recordsFromRows(rows: Record<string, unknown>[], sourceUrl = ''): ImportedSourceRecord[] {
  return rows.slice(0, 50000).flatMap((row, index) => {
    const explicitEnglishTitle = getField(row, [
      'english_title', 'en_title', 'title_en', 'titleenglish', 'name_english', 'original_title', 'movie_title_en',
    ])
    const explicitPersianTitle = getField(row, [
      'persian_title', 'fa_title', 'title_fa', 'titlepersian', 'name_persian', 'local_title', 'penglish_title', 'title_persian',
      'عنوان فارسی', 'نام فارسی', 'نام فیلم فارسی',
    ])
    const genericTitle = getField(row, [
      'title', 'name', 'movie_name', 'video_title', 'film_name', 'عنوان', 'نام', 'نام فیلم', 'عنوان فیلم', 'نام اثر', 'عنوان اثر',
    ])
    const genericTitleLanguage = detectLanguage(genericTitle)
    const titleEnglish = explicitEnglishTitle || (!explicitPersianTitle && genericTitle && genericTitleLanguage === 'en' ? genericTitle : '')
    const titlePersian = explicitPersianTitle || (!explicitEnglishTitle && genericTitle && genericTitleLanguage === 'fa' ? genericTitle : '')
    const title = titleEnglish || titlePersian
    if (!title) return []

    const explicitEnglish = getField(row, [
      'content_2', 'english_storyline', 'storyline_en', 'synopsis_en', 'plot_en', 'overview_en', 'description_en', 'summary_en',
    ])
    const explicitPersian = getField(row, [
      'content_1', 'persian_storyline', 'storyline_fa', 'synopsis_fa', 'plot_fa', 'overview_fa', 'description_fa', 'summary_fa', 'خلاصه داستان', 'شرح داستان', 'داستان', 'توضیحات',
    ])
    const genericSummary = getField(row, ['plot_summary', 'plotsummary', 'short_summary', 'summary', 'خلاصه داستان', 'خلاصه', 'خلاصه فیلم'])
    const genericPlot = getField(row, ['plot', 'story', 'synopsis', 'description', 'overview', 'bio', 'شرح داستان', 'داستان', 'توضیحات', 'متن داستان'])
    const genericDescription = [genericSummary, genericPlot].filter(Boolean).join('\n\nDetailed plot: ')
    const genericLanguage = getField(row, ['language', 'language_code', 'lang'])
    const detectedLanguage = genericLanguage.toLowerCase().startsWith('fa')
      ? 'fa'
      : genericLanguage.toLowerCase().startsWith('en')
        ? 'en'
        : detectLanguage(genericDescription)
    const persian = explicitPersian || (detectedLanguage === 'fa' ? genericDescription : '')
    const english = explicitEnglish || (detectedLanguage === 'en' ? genericDescription : '')
    const id = getField(row, ['external_id', 'externalid', 'source_id', 'id', 'imdb_id', 'slug', 'wiki_page', 'شناسه', 'کد فیلم', 'کد'])
    const rowUrl = getField(row, ['source_url', 'sourceurl', 'wiki_page', 'wikipage', 'url', 'link', 'movie_link', 'links', 'لینک', 'آدرس'])
    const kindText = getField(row, ['kind', 'type', 'media_type', 'format']).toLowerCase()
    return [{
      titleEnglish,
      titlePersian,
      year: parseYear(getField(row, ['year', 'release_year', 'production_year', 'released', 'سال', 'سال تولید', 'سال انتشار'])),
      kind: /series|tv|show|سریال/.test(kindText) ? 'series' : /movie|film|فیلم/.test(kindText) ? 'movie' : null,
      synopsisEnglish: english,
      synopsisPersian: persian,
      genre: getField(row, ['genre', 'genres', 'category', 'ژانر', 'ژانرها', 'دسته بندی']),
      director: getField(row, ['director', 'directors', 'created_by', 'کارگردان', 'کارگردانان']),
      cast: getField(row, ['cast', 'actors', 'actor', 'starring', 'بازیگران', 'بازیگر']),
      runtime: getField(row, ['runtime', 'duration', 'time', 'مدت زمان', 'مدت', 'زمان']),
      rating: getField(row, ['rating', 'score', 'imdb', 'امتیاز', 'نمره']),
      sourceUrl: rowUrl || sourceUrl,
      externalId: id || (keyOf(title) + '-' + (parseYear(getField(row, ['year', 'release_year', 'production_year'])) ?? 'undated') + '-' + (index + 1)),
      language: persian && !english ? 'fa' : 'en',
    }]
  })
}

export function buildKnowledgeDrafts(
  record: ImportedSourceRecord,
  sourceName: string,
  sourceLicense: string,
): ImportedKnowledgeDraft[] {
  const title = record.titleEnglish || record.titlePersian
  const commonEn = [
    record.titleEnglish ? 'English title: ' + record.titleEnglish : '',
    record.titlePersian ? 'Persian title: ' + record.titlePersian : '',
    record.year ? 'Release year: ' + record.year : '',
    record.kind ? 'Format: ' + record.kind : '',
    record.genre ? 'Genres: ' + record.genre : '',
    record.director ? 'Director: ' + record.director : '',
    record.cast ? 'Cast: ' + record.cast : '',
    record.runtime ? 'Runtime: ' + record.runtime : '',
    record.rating ? 'Source rating: ' + record.rating : '',
  ].filter(Boolean)
  const commonFa = [
    record.titlePersian ? 'عنوان فارسی: ' + record.titlePersian : '',
    record.titleEnglish ? 'عنوان انگلیسی: ' + record.titleEnglish : '',
    record.year ? 'سال انتشار: ' + record.year : '',
    record.kind ? 'نوع اثر: ' + (record.kind === 'series' ? 'سریال' : 'فیلم') : '',
    record.genre ? 'ژانر: ' + record.genre : '',
    record.director ? 'کارگردان: ' + record.director : '',
    record.cast ? 'بازیگران: ' + record.cast : '',
    record.runtime ? 'مدت زمان: ' + record.runtime : '',
    record.rating ? 'امتیاز منبع: ' + record.rating : '',
  ].filter(Boolean)
  const sourceUrl = record.sourceUrl || null
  const attribution = 'Imported from ' + sourceName + (sourceUrl ? ' — ' + sourceUrl : '') + '. Verify reuse rights and attribution before approval.'
  const baseId = record.externalId || keyOf(title)
  const docs: ImportedKnowledgeDraft[] = []

  if (record.synopsisEnglish) {
    docs.push({
      document_type: 'plot',
      document_title: title + ' — English synopsis',
      content: [...commonEn, 'Synopsis: ' + record.synopsisEnglish].join('\n'),
      language_code: 'en',
      source_name: sourceName,
      source_url: sourceUrl,
      source_license: sourceLicense,
      source_attribution: attribution,
      source_external_id: 'external-import:' + baseId + ':en',
    })
  }
  if (record.synopsisPersian) {
    docs.push({
      document_type: 'plot',
      document_title: (record.titlePersian || title) + ' — خلاصه داستان',
      content: [...commonFa, 'خلاصه داستان: ' + record.synopsisPersian].join('\n'),
      language_code: 'fa',
      source_name: sourceName,
      source_url: sourceUrl,
      source_license: sourceLicense,
      source_attribution: attribution,
      source_external_id: 'external-import:' + baseId + ':fa',
    })
  }
  if (docs.length === 0) {
    const language = record.language
    docs.push({
      document_type: 'overview',
      document_title: title + ' — imported metadata',
      content: [...(language === 'fa' ? commonFa : commonEn)].join('\n'),
      language_code: language,
      source_name: sourceName,
      source_url: sourceUrl,
      source_license: sourceLicense,
      source_attribution: attribution,
      source_external_id: 'external-import:' + baseId + ':' + language,
    })
  }
  return docs
}

export function normalizeImportTitle(value: string) {
  return keyOf(value)
}
