import Bull from 'bull'
import { randomUUID } from 'node:crypto'
import { MigratingQueue } from '../../services/MigratingQueue'

const url = process.env.QUEUE_TEST_REDIS_URL
const describeRedis = url ? describe : describe.skip

describeRedis('queue migration', () => {
  it('drains Bull jobs and processes new BullMQ jobs without mixing IDs', async () => {
    const name = 'migration-test-' + randomUUID()
    const legacy = new Bull<{ value: string }>(name, url!)
    const queue = new MigratingQueue<{ value: string }>(name, url!, { attempts: 2 })
    const seen: string[] = []
    try {
      const old = await legacy.add({ value: 'legacy' })
      const completed: Promise<void> = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Queue test timed out')), 20000)
        queue.on('completed', () => {
          if (seen.length === 2) {
            clearTimeout(timeout)
            resolve()
          }
        })
      })
      queue.process(2, async job => {
        seen.push(job.data.value)
      })
      const current = await queue.add({ value: 'current' })
      await completed
      expect(seen.sort()).toEqual(['current', 'legacy'])
      expect(current.id).toMatch(/^v2-/)
      expect((await queue.getJob(String(old.id)))?.data.value).toBe('legacy')
      expect((await queue.getJob(current.id!))?.data.value).toBe('current')
    } finally {
      await queue.close()
      await legacy.close()
    }
  }, 30000)
})
