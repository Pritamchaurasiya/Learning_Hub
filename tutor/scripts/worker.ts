import { Redis } from 'ioredis'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db, pool } from '../server/db'
import { project } from '../server/progress'
import { createTutorQueue, parseRedisUrl } from '../server/queue'
const url = parseRedisUrl(process.env.TUTOR_QUEUE_URL)
const metrics = new Redis(url)
metrics.on('error', error => console.error('Metrics Redis error', error.name))
const { queue, worker, close } = createTutorQueue(url, async job =>
  project(z.uuid().parse(job.data.attempt), metrics),
)
worker.on('error', (error) => console.error('Worker error', error.name))
queue.on('error', error => console.error('Queue error', error.name))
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
await close()
await metrics.quit()
await pool.end()
