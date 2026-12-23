import { fetchApi } from '../utils/api'

export const tutorLanguages = ['English', 'Hinglish', 'हिन्दी'] as const
export type TutorLanguage = (typeof tutorLanguages)[number]
export const usesStudio = () => window.location.origin === 'https://learninghub-385.pages.dev'

// Send the chapter only on a student action. Keep excerpts inside the tutor's
// character and UTF-8 limits, even with Devanagari or code in the text.
export function chapterExcerpts(input: string) {
  const text = input.replace(/\s+/g, ' ').trim()
  const encoder = new TextEncoder()
  const fits = (s: string) => s.length <= 2600 && encoder.encode(JSON.stringify(s)).length <= 3480
  if (fits(text)) return text
  const chars = Array.from(text)
  for (let width = 840; width > 0; width -= 40) {
    const take = Math.min(width, Math.floor(chars.length / 3))
    const mid = Math.floor((chars.length - take) / 2)
    const excerpts = [chars.slice(0, take), chars.slice(mid, mid + take), chars.slice(-take)]
      .map(s => s.join(''))
      .join(' … ')
    if (fits(excerpts)) return excerpts
  }
  throw new Error('Choose a shorter passage.')
}

async function studio(path: 'session' | 'coach', body: object) {
  const response = await fetch(`/api/studio/${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(path === 'session' ? 18000 : 46000),
  })
  if (response.status === 429) throw new TutorLimit()
  if (!response.ok) throw new Error('Study help unavailable')
  return response.json()
}

export class TutorLimit extends Error {
  constructor() {
    super('AI limit reached. Try later or use the chapter extracts.')
  }
}

async function ask(mode: 'Summary' | 'Explain', text: string, language: TutorLanguage) {
  const source = chapterExcerpts(text)
  if (!source) throw new Error('Missing chapter')
  const { data } = await fetchApi<{ data: { ticket: string } }>('/ai/tutor/launch', {
    method: 'POST',
    body: '{}',
  })
  if (!data?.ticket) throw new Error('Sign in to use the tutor')
  const session = await studio('session', { ticket: data.ticket })
  if (session?.profile !== 'account') throw new Error('Could not connect to your account')
  return studio('coach', {
    mode,
    language,
    source,
    history: [],
    level: 'Exam prep',
    message:
      mode === 'Summary'
        ? 'Summarize these chapter excerpts for exam revision.'
        : 'Explain the selected book passage in simple terms with an example.',
  })
}

export async function studySummary(text: string, language: TutorLanguage) {
  const result = await ask('Summary', text, language)
  if (
    typeof result?.summary !== 'string' ||
    !result.summary.trim() ||
    !Array.isArray(result.keyTakeaways) ||
    !result.keyTakeaways.length ||
    result.keyTakeaways.length > 4 ||
    !result.keyTakeaways.every((point: unknown) => typeof point === 'string' && point.trim())
  )
    throw new Error('Incomplete summary')
  return {
    source: 'ai',
    summary: result.summary as string,
    keyTakeaways: result.keyTakeaways as string[],
  }
}

export async function explainSelection(text: string, language: TutorLanguage) {
  const result = await ask('Explain', text, language)
  if (typeof result?.text !== 'string' || !result.text.trim())
    throw new Error('Incomplete explanation')
  return { source: 'ai', explanation: result.text as string, analogy: undefined }
}
