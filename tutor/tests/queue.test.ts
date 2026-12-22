import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { createTutorQueue } from '../server/queue'

test('rejects non-Redis queue URLs before connecting', () => {
  assert.throws(() => createTutorQueue('https://example.invalid', async () => {}))
})

test('Tutor queue processes jobs and interoperates with the previous worker', {
  skip: !process.env.TUTOR_TEST_REDIS_URL,
  timeout: 45000,
}, async () => {
  const url = process.env.TUTOR_TEST_REDIS_URL!
  const name = 'tutor-test-' + randomUUID()
  const seen: string[] = []
  const current = createTutorQueue(url, async job => {
    seen.push(job.data.attempt)
  }, name)
  current.queue.on('error', () => {})
  current.worker.on('error', () => {})
  const connection = new Redis(url, { maxRetriesPerRequest: null })
  const legacy = process.env.TUTOR_LEGACY_BULLMQ
    ? createRequire(import.meta.url)(process.env.TUTOR_LEGACY_BULLMQ) as typeof import('bullmq')
    : undefined
  const producer: Queue<{ attempt: string }> = legacy
    ? new legacy.Queue(name, { connection })
    : current.queue
  producer.on('error', () => {})
  let oldWorker: Worker<{ attempt: string }> | undefined
  try {
    const completed = once(current.worker, 'completed', { signal: AbortSignal.timeout(15000) })
    await producer.add('project', { attempt: 'old-producer' })
    await completed
    assert.deepEqual(seen, ['old-producer'])
    if (legacy) {
      await current.worker.close()
      oldWorker = new legacy.Worker(name, async job => {
        seen.push(job.data.attempt)
      }, { connection })
      oldWorker.on('error', () => {})
      const oldCompleted = once(oldWorker, 'completed', { signal: AbortSignal.timeout(15000) })
      await current.queue.add('project', { attempt: 'new-producer' })
      await oldCompleted
      assert.deepEqual(seen, ['old-producer', 'new-producer'])
    }
  } finally {
    await oldWorker?.close()
    await current.worker.close()
    await current.queue.obliterate({ force: true })
    if (producer !== current.queue) await producer.close()
    await current.close()
    await connection.quit()
  }
})
