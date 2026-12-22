import { Queue, Worker, type Processor } from 'bullmq'
import { Redis } from 'ioredis'
import { z } from 'zod'

const redisUrl = z.url().refine(value => {
  const protocol = new URL(value).protocol
  return protocol === 'redis:' || protocol === 'rediss:'
}, 'Expected a Redis URL')

export function parseRedisUrl(value: unknown): string {
  return redisUrl.parse(value)
}

export function createTutorQueue(
  url: string,
  processor: Processor<{ attempt: string }, void>,
  name = 'tutor-progress'
) {
  const connection = new Redis(parseRedisUrl(url), { maxRetriesPerRequest: null })
  const queue = new Queue<{ attempt: string }, void>(name, { connection })
  const worker = new Worker<{ attempt: string }, void>(name, processor, {
    connection,
    concurrency: 4,
  })
  async function close() {
    try {
      await worker.close()
    } finally {
      try {
        await queue.close()
      } finally {
        await connection.quit()
      }
    }
  }
  return { queue, worker, close }
}
