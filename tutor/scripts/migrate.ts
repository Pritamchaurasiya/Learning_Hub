import { concepts } from '../lib/concepts'
import { Client } from 'pg'
import { readFile } from 'node:fs/promises'
import { lessons, notes } from '../lib/catalog'
export async function migrate() {
  if (!process.env.DIRECT_URL) throw new Error('DIRECT_URL required')
  const c = new Client({
    connectionString: process.env.DIRECT_URL,
    connectionTimeoutMillis: 10000,
  })
  await c.connect()
  try {
    await c.query('BEGIN')
    await c.query('SELECT pg_advisory_xact_lock(7039062)')
    await c.query(
      await readFile(new URL('../migrations/001_tutor.sql', import.meta.url), 'utf8'),
    )
    await c.query(
      await readFile(new URL('../migrations/002_ai_usage.sql', import.meta.url), 'utf8'),
    )
    const bge = Boolean(process.env.CF_AI_ACCOUNT && process.env.CF_AI_TOKEN)
    for (const l of lessons)
      await c.query(
        `INSERT INTO tutor_documents(id,title,body,embedding) VALUES($1,$2,$3,$4::vector)
   ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,body=EXCLUDED.body,embedding=EXCLUDED.embedding
   WHERE (tutor_documents.title,tutor_documents.body) IS DISTINCT FROM (EXCLUDED.title,EXCLUDED.body) OR (EXCLUDED.embedding IS NOT NULL AND tutor_documents.embedding IS NULL)`,
        [
          l.id,
          l.title,
          notes(l),
          bge ? null : JSON.stringify(concepts(l.title + ' ' + notes(l))),
        ],
      )
    await c.query('DELETE FROM tutor_tickets WHERE expires_at < now()')
    await c.query('COMMIT')
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    await c.end()
  }
}
if (process.argv[1]?.endsWith('migrate.ts')) await migrate()
