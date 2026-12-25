import Bull from 'bull'
import { randomUUID } from 'node:crypto'
import { MigratingQueue } from '../../services/MigratingQueue'

const url = process.env.QUEUE_TEST_REDIS_URL
const describeRedis = url ? describe : describe.skip

describeRedis('queue migration', () => {
  it('reports legacy backlog and repeat schedules independently of BullMQ', async () => {
    const name = 'migration-status-test-' + randomUUID()
    const legacy = new Bull<{ value: string }>(name, url!)
    const queue = new MigratingQueue<{ value: string }>(name, url!)
    try {
      await legacy.pause()
      await legacy.add({ value: 'paused' })
      await legacy.add({ value: 'delayed' }, { delay: 60000 })
      await legacy.add({ value: 'repeat' }, { repeat: { every: 60000 } })
      await queue.add({ value: 'current' })
      const status = await queue.getLegacyMigrationStatus()
      expect(status.paused).toBe(1)
      expect(status.delayed).toBeGreaterThanOrEqual(1)
      expect(status.hasPendingJobs).toBe(true)
      expect(status.hasRepeatableJobs).toBe(true)
    } finally {
      await legacy.obliterate({ force: true })
      await queue.close()
      await legacy.close()
    }
  }, 30000)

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
