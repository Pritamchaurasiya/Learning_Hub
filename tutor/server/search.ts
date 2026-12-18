import { concepts } from '../lib/concepts'
import { z } from 'zod'
import { sql } from 'drizzle-orm'
import { db } from './db'
import type { SearchHit } from '../lib/contracts'
const vector = z.array(z.number().finite()).length(384)
export async function embed(text: string) {
  const { CF_AI_ACCOUNT, CF_AI_TOKEN } = process.env
  if (!CF_AI_ACCOUNT || !CF_AI_TOKEN) return concepts(text)
  const r = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' +
      CF_AI_ACCOUNT +
      '/ai/run/@cf/baai/bge-small-en-v1.5',
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + CF_AI_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: [text] }),
      signal: AbortSignal.timeout(1800),
    },
  )
  if (!r.ok) throw new Error('Embedding service unavailable')
  return z.object({ result: z.object({ data: z.array(vector).length(1) }) }).parse(await r.json())
    .result.data[0]
}
export async function search(q: string) {
  const embedding = await embed(q).catch(() => null)
  const v = embedding ? JSON.stringify(embedding) : null
  const { rows } =
    await db.execute<SearchHit>(sql`WITH query AS (SELECT websearch_to_tsquery('english',${q}) AS terms),
 lexical AS (SELECT id,row_number() OVER(ORDER BY ts_rank_cd(search,terms) DESC,id) AS rank
 FROM tutor_documents,query WHERE search @@ terms ORDER BY rank LIMIT 32),
 nearest AS (SELECT id,embedding <=> ${v}::vector AS distance FROM tutor_documents
 WHERE embedding IS NOT NULL AND ${v}::vector IS NOT NULL ORDER BY embedding <=> ${v}::vector LIMIT 32),
 semantic AS (SELECT id,row_number() OVER(ORDER BY distance,id) AS rank FROM nearest WHERE distance<0.55)
 SELECT d.id,d.title FROM lexical l FULL JOIN semantic s USING(id) JOIN tutor_documents d USING(id)
 ORDER BY coalesce(1.0/(60+l.rank),0)+coalesce(1.0/(60+s.rank),0) DESC,d.id LIMIT 12`)
  return rows
}
