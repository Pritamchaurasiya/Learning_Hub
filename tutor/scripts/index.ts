import { db, pool } from '../server/db'
import { embed } from '../server/search'
import { sql } from 'drizzle-orm'
if (!process.env.CF_AI_ACCOUNT || !process.env.CF_AI_TOKEN)
  throw new Error('Cloudflare AI credentials required')
try {
  const { rows } = await db.execute<{ id: string; title: string; body: string }>(
    sql`SELECT id,title,body FROM tutor_documents`,
  )
  for (const { id, title, body } of rows) {
    const v = await embed(title + ' ' + body)
    if (!v) throw new Error('Configure Workers AI credentials before indexing.')
    await db.execute(
      sql`UPDATE tutor_documents SET embedding=${JSON.stringify(v)}::vector WHERE id=${id} AND title=${title} AND body=${body}`,
    )
  }
} finally {
  await pool.end()
}
