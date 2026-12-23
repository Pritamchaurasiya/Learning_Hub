import Bull from 'bull'
import { Queue, Worker, type Job as MQJob, type JobsOptions } from 'bullmq'
import { Redis } from 'ioredis'
import { EventEmitter } from 'node:events'
import { randomUUID } from 'node:crypto'
import logger from '../utils/logger'

export interface QueueJob<T> {
  id?: string
  data: T
  opts: { attempts?: number }
  attemptsMade: number
  getState(): Promise<string>
  progress(): unknown
}

// New writes use a separate prefix. Both consumers run until the Bull backlog is drained.
export class MigratingQueue<T> extends EventEmitter {
  private legacy: Bull.Queue<T>
  private queue: Queue
  private connection: Redis
  private worker?: Worker

  constructor(
    public readonly name: string,
    url: string,
    private defaults: JobsOptions = {}
  ) {
    super()
    this.connection = new Redis(url, { maxRetriesPerRequest: null })
    this.legacy = new Bull<T>(name, url, { defaultJobOptions: defaults })
    this.queue = new Queue(name, {
      connection: this.connection,
      prefix: 'lh-bmq',
      defaultJobOptions: defaults,
    })
    this.legacy.on('error', error => logger.error(`Legacy queue ${name} error`, error))
    this.queue.on('error', error => logger.error(`Queue ${name} error`, error))
  }

  private normalize(job: Bull.Job<T> | MQJob): QueueJob<T> {
    return {
      id: job.id == null ? undefined : String(job.id),
      data: job.data,
      opts: job.opts,
      attemptsMade: job.attemptsMade,
      getState: () => job.getState(),
      progress: () => (typeof job.progress === 'function' ? job.progress() : job.progress),
    }
  }

  process(processor: (job: QueueJob<T>) => Promise<unknown>): void
  process(concurrency: number, processor: (job: QueueJob<T>) => Promise<unknown>): void
  process(
    concurrencyOrProcessor: number | ((job: QueueJob<T>) => Promise<unknown>),
    handler?: (job: QueueJob<T>) => Promise<unknown>
  ): void {
    const concurrency = typeof concurrencyOrProcessor === 'number' ? concurrencyOrProcessor : 1
    const processor =
      typeof concurrencyOrProcessor === 'function' ? concurrencyOrProcessor : handler!
    void this.legacy
      .process(concurrency, job => processor(this.normalize(job)))
      .catch(error => logger.error(`Legacy queue ${this.name} processor error`, error))
    this.legacy.on('completed', job => this.emit('completed', this.normalize(job)))
    this.legacy.on('failed', (job, error) => this.emit('failed', job && this.normalize(job), error))
    this.worker = new Worker(this.name, job => processor(this.normalize(job)), {
      connection: this.connection,
      prefix: 'lh-bmq',
      concurrency,
    })
    this.worker.on('completed', job => this.emit('completed', this.normalize(job)))
    this.worker.on('failed', (job, error) => this.emit('failed', job && this.normalize(job), error))
    this.worker.on('error', error => logger.error(`Queue ${this.name} worker error`, error))
  }

  async add(data: T, options: JobsOptions = {}): Promise<QueueJob<T>> {
    const job = await this.queue.add('job', data, { ...options, jobId: `v2-${randomUUID()}` })
    return this.normalize(job)
  }

  async getJob(id: string): Promise<QueueJob<T> | null> {
    const job = id.startsWith('v2-') ? await this.queue.getJob(id) : await this.legacy.getJob(id)
    return job ? this.normalize(job) : null
  }

  async getJobCounts() {
    const [legacy, current] = await Promise.all([
      this.legacy.getJobCounts(),
      this.queue.getJobCounts(),
    ])
    return {
      waiting: (legacy.waiting ?? 0) + (current.waiting ?? 0),
      active: (legacy.active ?? 0) + (current.active ?? 0),
      completed: (legacy.completed ?? 0) + (current.completed ?? 0),
      failed: (legacy.failed ?? 0) + (current.failed ?? 0),
      delayed: (legacy.delayed ?? 0) + (current.delayed ?? 0),
    }
  }

  // Counts are read independently of BullMQ so operators can assess the old queue.
  async getLegacyMigrationStatus() {
    const [counts, repeatable, paused] = await Promise.all([
      this.legacy.getJobCounts(),
      this.legacy.getRepeatableJobs(0, 0),
      this.legacy.getJobCountByTypes('paused'),
    ])
    const waiting = counts.waiting ?? 0
    const active = counts.active ?? 0
    const delayed = counts.delayed ?? 0
    const failed = counts.failed ?? 0
    return {
      waiting,
      paused,
      active,
      delayed,
      failed,
      hasRepeatableJobs: repeatable.length > 0,
      hasPendingJobs: waiting + paused + active + delayed > 0,
    }
  }

  async close() {
    await Promise.all([this.worker?.close(), this.legacy.close()])
    try {
      await this.queue.close()
    } finally {
      await this.connection.quit()
    }
  }

  private async count(state: 'waiting' | 'active' | 'completed' | 'failed') {
    return (await this.getJobCounts())[state]
  }
  async getWaitingCount() {
    return this.count('waiting')
  }
  async getActiveCount() {
    return this.count('active')
  }
  async getCompletedCount() {
    return this.count('completed')
  }
  async getFailedCount() {
    return this.count('failed')
  }
}
