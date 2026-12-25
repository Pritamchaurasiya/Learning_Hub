import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { z } from 'zod'
export const pool = new Pool({
  connectionString: z.string().url().parse(process.env.DATABASE_URL),
  max: process.env.TUTOR_LOCAL ? 1 : 4,
  idleTimeoutMillis: 20000,
  connectionTimeoutMillis: 6000,
  query_timeout: 6000,
  application_name: 'learninghub-tutor',
})
pool.on('error', (e) => console.error('Tutor pool error', e.name))
export const db = drizzle(pool)
export class Rejected extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 409 | 429 | 503 = 400,
  ) {
    super(message)
  }
}
