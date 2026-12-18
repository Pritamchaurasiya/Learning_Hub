import { Redis } from 'ioredis'
import { Queue, Worker } from 'bullmq'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db, pool } from '../server/db'
import { project } from '../server/progress'
const url = z
  .string()
  .regex(/^rediss?:\/\//)
  .parse(process.env.TUTOR_QUEUE_URL)
const metrics = new Redis(url)
const connection = { url, maxRetriesPerRequest: null }
const queue = new Queue('tutor-progress', { connection })
const worker = new Worker(
  'tutor-progress',
  async (job) => project(z.uuid().parse(job.data.attempt), metrics),
  { connection, concurrency: 4 },
)
worker.on('error', (error) => console.error('Worker error', error.name))
let running = true
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, () => {
    running = false
  })
while (running) {
  try {
    const { rows } = await db.execute<{ attempt: string }>(
      sql`SELECT attempt FROM tutor_events WHERE synced_at IS NULL ORDER BY created_at LIMIT 100`,
    )
    if (rows.length)
      await queue.addBulk(
        rows.map(({ attempt }) => ({
          name: 'project',
          data: { attempt },
          opts: {
            jobId: attempt,
            attempts: 5,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        })),
      )
  } catch (e) {
    console.error('Outbox unavailable', e instanceof Error ? e.name : 'unknown')
  }
  await new Promise((resolve) => setTimeout(resolve, 1500))
}
await worker.close()
await queue.close()
await metrics.quit()
await pool.end()
