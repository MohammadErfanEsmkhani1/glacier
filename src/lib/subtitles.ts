export type SubtitleCue = { startMs: number; endMs: number; text: string }
export type SubtitleChunk = { startMs: number; endMs: number; text: string; index: number }

function timestampMs(value: string): number | null {
  const match = value.trim().replace(',', '.').match(/^(?:(\d+):)?(\d{1,2}):(\d{2})\.(\d{1,3})$/)
  if (!match) return null
  const hours = Number(match[1] ?? 0)
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const millis = Number((match[4] + '00').slice(0, 3))
  if (minutes > 59 || seconds > 59) return null
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + millis
}

function cleanCueText(value: string): string {
  return value
    .replace(/<\/?(?:i|b|u|font|c|ruby|rt|v|lang)[^>]*>/gi, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/\\N/g, '\n')
    .replace(/\\h/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

function parseSrtVtt(source: string): SubtitleCue[] {
  const normalized = source.replace(/^\uFEFF/, '').replace(/\r/g, '')
  const blocks = normalized.split(/\n{2,}/)
  const cues: SubtitleCue[] = []
  for (const block of blocks) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    const timingIndex = lines.findIndex((line) => line.includes('-->'))
    if (timingIndex < 0) continue
    const [startRaw, endRaw] = lines[timingIndex].split('-->').map((part) => part.trim().split(/\s+/)[0])
    const startMs = timestampMs(startRaw)
    const endMs = timestampMs(endRaw)
    const text = cleanCueText(lines.slice(timingIndex + 1).join('\n'))
    if (startMs === null || endMs === null || endMs <= startMs || !text) continue
    cues.push({ startMs, endMs, text })
  }
  return cues.sort((a, b) => a.startMs - b.startMs)
}

function parseAss(source: string): SubtitleCue[] {
  const lines = source.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n')
  let inEvents = false
  let fields = ['Layer', 'Start', 'End', 'Style', 'Name', 'MarginL', 'MarginR', 'MarginV', 'Effect', 'Text']
  const cues: SubtitleCue[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (/^\[Events\]$/i.test(trimmed)) { inEvents = true; continue }
    if (/^\[/.test(trimmed)) { inEvents = false; continue }
    if (!inEvents) continue
    if (/^Format:/i.test(trimmed)) {
      fields = trimmed.slice(trimmed.indexOf(':') + 1).split(',').map((field) => field.trim())
      continue
    }
    if (!/^Dialogue:/i.test(trimmed)) continue
    const raw = trimmed.slice(trimmed.indexOf(':') + 1).trim()
    const textIndex = fields.findIndex((field) => field.toLowerCase() === 'text')
    const values: string[] = []
    let remainder = raw
    for (let index = 0; index < (textIndex < 0 ? fields.length - 1 : textIndex); index += 1) {
      const comma = remainder.indexOf(',')
      if (comma < 0) break
      values.push(remainder.slice(0, comma))
      remainder = remainder.slice(comma + 1)
    }
    values.push(remainder)
    const row = Object.fromEntries(fields.map((field, index) => [field.toLowerCase(), values[index] ?? '']))
    const startMs = timestampMs((row.start ?? '').replace(/\.(\d{2})$/, '.$100'))
    const endMs = timestampMs((row.end ?? '').replace(/\.(\d{2})$/, '.$100'))
    const text = cleanCueText(row.text ?? '')
    if (startMs === null || endMs === null || endMs <= startMs || !text) continue
    cues.push({ startMs, endMs, text })
  }
  return cues.sort((a, b) => a.startMs - b.startMs)
}

export function parseSubtitleFile(source: string, format: string): SubtitleCue[] {
  const cues = format === 'ass' || format === 'ssa' ? parseAss(source) : parseSrtVtt(source)
  if (cues.length === 0) throw new Error('No valid subtitle cues were found. Check the file format and encoding.')
  return cues
}

export function chunkSubtitleCues(cues: SubtitleCue[], targetWindowMs = 60000, overlapMs = 15000): SubtitleChunk[] {
  if (cues.length === 0) return []
  const chunks: SubtitleChunk[] = []
  let start = cues[0].startMs
  let index = 0
  while (start <= cues[cues.length - 1].endMs) {
    const end = start + targetWindowMs
    const selected = cues.filter((cue) => cue.endMs >= start && cue.startMs <= end)
    if (selected.length > 0) {
      const text = selected.map((cue) => cue.text).join('\n').slice(0, 9000)
      if (text.trim()) chunks.push({
        index: index++,
        startMs: selected[0].startMs,
        endMs: selected[selected.length - 1].endMs,
        text,
      })
    }
    if (end >= cues[cues.length - 1].endMs) break
    start = end - overlapMs
  }
  return chunks
}
