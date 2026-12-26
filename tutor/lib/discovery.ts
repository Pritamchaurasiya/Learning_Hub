import { z } from 'zod'

export const plugins = ['papers', 'wiki', 'github', 'web'] as const
export const plugin = z.enum(plugins)
export type Plugin = z.infer<typeof plugin>
export const providers: Record<Plugin, string> = {
  papers: 'Crossref',
  wiki: 'Wikipedia',
  github: 'GitHub',
  web: 'Brave Search',
}
export const discoveryInput = z.strictObject({
  topic: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[^\u0000-\u001f\u007f]+$/u),
  tools: z
    .array(plugin)
    .min(1)
    .max(4)
    .refine((ids) => new Set(ids).size === ids.length),
})
export const reference = z
  .strictObject({
    tool: plugin,
    title: z.string().trim().min(1).max(210),
    excerpt: z.string().trim().min(1).max(620),
    url: z.string().max(1024).url(),
    detail: z.string().max(200),
  })
  .refine(({ url, tool }) => {
    try {
      const u = new URL(url)
      if (u.protocol !== 'https:' || u.username || u.password || u.port) return false
      switch (tool) {
        case 'papers':
          return u.hostname === 'doi.org' && /^\/10\.\d{4,9}\//.test(u.pathname)
        case 'github':
          return u.hostname === 'github.com' && /^\/[\w-]+\/[\w.-]+$/.test(u.pathname)
        case 'wiki':
          return /^(en|hi)\.wikipedia\.org$/.test(u.hostname) && u.pathname.startsWith('/wiki/')
        case 'web':
          return (
            /\.[a-z]{2,}$/i.test(u.hostname) && !/\.(local|internal|localhost)$/i.test(u.hostname)
          )
      }
    } catch {
      return false
    }
  })
export type Reference = z.infer<typeof reference>
export const discovery = z.strictObject({
  results: z.array(reference).max(6),
  unavailable: z.array(plugin).max(4),
  unconfigured: z.array(plugin).max(4),
})
export type Discovery = z.infer<typeof discovery>

// Reserve space for the question, the system prompt and JSON framing even for
// Devanagari text. Keep each label on one line so excerpts cannot add IDs.
export function evidence(items: Reference[]) {
  const encoder = new TextEncoder()
  const selected = items.slice(0, 3)
  function clipped(s: string, bytes: number) {
    let text = ''
    for (const c of s.replace(/\s+/g, ' ')) {
      bytes -= encoder.encode(c).length
      if (bytes < 0) break
      text += c
    }
    return text
  }
  return selected
    .map(
      (r, i) =>
        `[${i + 1}] ${providers[r.tool]} · ${clipped(r.title, 128)} — ${clipped(r.excerpt, 530)}`,
    )
    .join('\n')
}

// Planning can narrow the search to public words and tools already chosen
// by the learner. A provider never receives free-form model output.
export const proposedPlan = z.strictObject({
  keywords: z.array(z.string().min(1).max(60)).min(1).max(8),
  tools: z.array(plugin).min(1).max(4),
})
export function approvePlan(input: unknown, topic: string, allowed: Plugin[]) {
  const plan = proposedPlan.parse(input)
  const words = topic.match(/[\p{L}\p{M}\p{N}+#-]+/gu) ?? []
  const selected = new Set(plan.keywords.map((word) => word.toLowerCase()))
  const query = words.filter((word) => selected.has(word.toLowerCase())).join(' ')
  const tools = allowed.filter((id) => plan.tools.includes(id))
  return discoveryInput.parse({ topic: query, tools })
}
