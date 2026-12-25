import { z } from 'zod'
import { reference, type Discovery, type Plugin, type Reference } from '../lib/discovery'

const paper = z.object({
  DOI: z
    .string()
    .regex(/^10\.\d{4,9}\/[^\s?#]+$/i)
    .max(240),
  title: z.array(z.string()).min(1),
  abstract: z.string(),
  author: z.array(z.object({ family: z.string().optional() })).optional(),
  'container-title': z.array(z.string()).optional(),
  issued: z.object({ 'date-parts': z.array(z.array(z.number())) }).optional(),
})
function clean(s: string, max: number) {
  return s
    .replace(/<[^>]{1,300}>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;|&gt;|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}
export function papers(payload: unknown) {
  const {
    message: { items },
  } = z.object({ message: z.object({ items: z.array(z.unknown()).max(12) }) }).parse(payload)
  const seen = new Set<string>()
  return items
    .flatMap((v) => {
      const p = paper.safeParse(v)
      if (!p.success) return []
      const a = p.data,
        title = clean(a.title[0], 210),
        excerpt = clean(a.abstract, 620).replace(/^abstract\s*/i, '')
      if (!title || excerpt.length < 60 || seen.has(title)) return []
      seen.add(title)
      return [
        {
          title,
          excerpt,
          doi: a.DOI,
          author: clean(a.author?.[0]?.family ?? '', 50),
          journal: clean(a['container-title']?.[0] ?? '', 100),
          year: a.issued?.['date-parts'][0]?.[0] ?? null,
        },
      ]
    })
    .slice(0, 3)
}
const userAgent = 'LearningHub/1.0 (https://learninghub-385.pages.dev)'

// No caller-controlled endpoints, redirects, credentials or returned URLs are fetched.
async function request(
  endpoint: string,
  params: Record<string, string>,
  signal: AbortSignal,
  key?: string,
) {
  const response = await fetch(endpoint + '?' + new URLSearchParams(params), {
    signal,
    redirect: 'manual',
    headers: {
      Accept: 'application/json',
      'User-Agent': userAgent,
      ...(key ? { 'X-Subscription-Token': key } : {}),
    },
  })
  if (response.status !== 200 || !response.body) throw new Error('Search unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0,
    text = ''
  for (;;) {
    const part = await reader.read()
    if (part.done) break
    size += part.value.byteLength
    if (size > 512000) {
      await reader.cancel()
      throw new Error('Search response too large')
    }
    text += decoder.decode(part.value, { stream: true })
  }
  return JSON.parse(text + decoder.decode()) as unknown
}

export async function searchPapers(q: string, signal: AbortSignal) {
  return papers(
    await request(
      'https://api.crossref.org/works',
      {
        'query.bibliographic': q,
        rows: '6',
        filter: 'type:journal-article,has-abstract:true',
        select: 'DOI,title,author,issued,container-title,abstract',
      },
      signal,
    ),
  )
}

const rows = z.array(z.unknown()).max(20)
const wikiRow = z.object({ title: z.string(), snippet: z.string() })
const repoRow = z.object({
  full_name: z.string().regex(/^[\w-]+\/[\w.-]+$/),
  description: z.string(),
  stargazers_count: z.number().int().nonnegative(),
  language: z.string().nullish(),
  archived: z.boolean().optional(),
  fork: z.boolean().optional(),
})
const webRow = z.object({ title: z.string(), description: z.string(), url: z.string() })
function mapRows<T>(data: unknown[], schema: z.ZodType<T>, convert: (value: T) => Reference) {
  return data.flatMap((row) => {
    const parsed = schema.safeParse(row)
    if (!parsed.success) return []
    const valid = reference.safeParse(convert(parsed.data))
    return valid.success ? [valid.data] : []
  })
}
type Search = (q: string, signal: AbortSignal, apiKey?: string) => Promise<Reference[]>
const registry: Record<Plugin, Search> = {
  async papers(q, signal) {
    const list = await searchPapers(q, signal)
    return list
      .map((p) => ({
        tool: 'papers' as const,
        title: p.title,
        excerpt: p.excerpt,
        url: 'https://doi.org/' + p.doi.split('/').map(encodeURIComponent).join('/'),
        detail: [p.author, p.year, p.journal].filter(Boolean).join(' · '),
      }))
      .filter((item) => reference.safeParse(item).success)
  },
  async wiki(q, signal) {
    const host = /[\u0900-\u097f]/.test(q) ? 'https://hi.wikipedia.org' : 'https://en.wikipedia.org'
    const data = await request(
      host + '/w/api.php',
      {
        action: 'query',
        list: 'search',
        srsearch: q,
        srlimit: '6',
        format: 'json',
      },
      signal,
    )
    const list = z.object({ query: z.object({ search: rows }) }).parse(data).query.search
    return mapRows(list, wikiRow, (item) => ({
      tool: 'wiki',
      title: clean(item.title, 210),
      excerpt: clean(item.snippet, 620),
      url: host + '/wiki/' + encodeURIComponent(item.title.replace(/ /g, '_')),
      detail: 'Encyclopedia excerpt',
    }))
  },
  async github(q, signal) {
    const data = await request(
      'https://api.github.com/search/repositories',
      {
        q: q + ' in:name,description,topics fork:false archived:false',
        per_page: '6',
      },
      signal,
    )
    const list = z.object({ items: rows }).parse(data).items
    return mapRows(
      list,
      repoRow.refine((item) => !item.archived && !item.fork),
      (item) => ({
        tool: 'github',
        title: item.full_name,
        excerpt: clean(item.description, 620),
        url: 'https://github.com/' + item.full_name,
        detail: [item.language, item.stargazers_count + ' stars'].filter(Boolean).join(' · '),
      }),
    )
  },
  async web(q, signal, key) {
    if (!key) throw new Error('Search not configured')
    const data = await request(
      'https://api.search.brave.com/res/v1/web/search',
      {
        q,
        count: '6',
        safesearch: 'strict',
        text_decorations: 'false',
      },
      signal,
      key,
    )
    const list = z.object({ web: z.object({ results: rows }) }).parse(data).web.results
    return mapRows(list, webRow, (item) => ({
      tool: 'web',
      title: clean(item.title, 210),
      excerpt: clean(item.description, 620),
      url: item.url,
      detail: 'Search snippet',
    }))
  },
}

const tokens = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}\p{M}]+/gu) ?? []
// Positive-IDF BM25 with title boosts. Diversify the first three citations
// across relevant tools, then fill the reading list by relevance.
export function rank(topic: string, candidates: Reference[]) {
  const seen = new Set<string>()
  const terms = new Set(tokens(topic))
  const df = new Map<string, number>()
  const docs = candidates.flatMap((item) => {
    const url = item.url.split('#')[0].replace(/\/$/, '').toLowerCase()
    const title = tokens(item.title).join(' ')
    if (!title || seen.has(url) || seen.has(title)) return []
    seen.add(url)
    seen.add(title)
    const words = tokens(item.title + ' ' + item.title + ' ' + item.excerpt)
    const tf = new Map<string, number>()
    for (const key of words) if (terms.has(key)) tf.set(key, (tf.get(key) ?? 0) + 1)
    for (const key of tf.keys()) df.set(key, (df.get(key) ?? 0) + 1)
    return [{ item, tf, length: words.length, score: 0 }]
  })
  if (!docs.length) return []
  const average = docs.reduce((sum, d) => sum + d.length, 0) / docs.length
  for (const doc of docs) {
    for (const [key, count] of doc.tf) {
      const frequency = df.get(key) ?? 0
      const idf = Math.log1p((docs.length - frequency + 0.5) / (frequency + 0.5))
      doc.score += (idf * count * 2.2) / (count + 1.2 * (0.25 + (0.75 * doc.length) / average))
    }
  }
  const sorted = docs.filter((d) => d.score > 0).sort((a, b) => b.score - a.score)
  const first = new Map<Plugin, Reference>()
  for (const { item } of sorted) if (!first.has(item.tool)) first.set(item.tool, item)
  return [...new Set([...first.values(), ...sorted.map((d) => d.item)])].slice(0, 6)
}

export async function discover(
  topic: string,
  tools: Plugin[],
  signal: AbortSignal,
  webKey?: string,
): Promise<Discovery> {
  const active = tools.filter((tool) => tool !== 'web' || webKey)
  const unconfigured = tools.filter((tool) => !active.includes(tool))
  const results = await Promise.allSettled(
    active.map((tool) => registry[tool](topic, signal, tool === 'web' ? webKey : undefined)),
  )
  const unavailable = active.filter((_, i) => results[i].status === 'rejected')
  return {
    results: rank(
      topic,
      results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])),
    ),
    unavailable,
    unconfigured,
  }
}
