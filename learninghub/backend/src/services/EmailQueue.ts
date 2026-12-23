import { MigratingQueue } from './MigratingQueue'
import { z } from 'zod'
import { emailService, type EmailOptions } from './EmailService'
import logger from '../utils/logger'

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379'

export interface EmailJobData {
  type: 'send'
  options: EmailOptions
}

export interface TemplateEmailJobData {
  type:
    | 'verification'
    | 'passwordReset'
    | 'welcome'
    | 'contestNotification'
    | 'subscriptionConfirmation'
  to: string
  templateData: Record<string, unknown>
}

export type EmailJob = EmailJobData | TemplateEmailJobData

const profile = z.object({ username: z.string().optional() })
const tokenData = profile.extend({ token: z.string().min(1) })
const contestData = profile.extend({ contestTitle: z.string().min(1), startTime: z.coerce.date() })
const subscriptionData = profile.extend({ tierName: z.string().min(1), amount: z.string().min(1) })

async function deliverEmailJob(data: EmailJob): Promise<void> {
  let sent: boolean
  switch (data.type) {
    case 'send':
      sent = await emailService.sendInline(data.options)
      break
    case 'verification': {
      const { token, username } = tokenData.parse(data.templateData)
      sent = await emailService.sendVerificationEmail(data.to, token, username)
      break
    }
    case 'passwordReset': {
      const { token, username } = tokenData.parse(data.templateData)
      sent = await emailService.sendPasswordResetEmail(data.to, token, username)
      break
    }
    case 'welcome': {
      const { username } = profile.parse(data.templateData)
      sent = await emailService.sendWelcomeEmail(data.to, username)
      break
    }
    case 'contestNotification': {
      const { contestTitle, startTime, username } = contestData.parse(data.templateData)
      sent = await emailService.sendContestNotification(data.to, contestTitle, startTime, username)
      break
    }
    case 'subscriptionConfirmation': {
      const { tierName, amount, username } = subscriptionData.parse(data.templateData)
      sent = await emailService.sendSubscriptionConfirmation(data.to, tierName, amount, username)
      break
    }
    default:
      throw new Error('Unknown email job type')
  }
  if (!sent) throw new Error('Email delivery failed')
}

class EmailQueueService {
  private queue: MigratingQueue<EmailJob> | null = null
  private isInitialized = false

  constructor() {
    if (process.env.NODE_ENV !== 'test' && process.env.REDIS_ENABLED === 'true') {
      this.initialize()
    }
  }

  private initialize(): void {
    try {
      this.queue = new MigratingQueue<EmailJob>('mailer-queue', REDIS_URL, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: 100,
        removeOnFail: 50,
      })

      void this.queue.process(job => deliverEmailJob(job.data))

      this.queue.on('completed', job => {
        logger.debug(`[EmailQueue] Job ${job.id} completed: ${job.data.type}`)
      })

      this.queue.on('failed', (job, err) => {
        logger.error(`[EmailQueue] Job ${job?.id} failed: ${err.message}`)
      })

      this.isInitialized = true
      logger.info('[EmailQueue] Email queue initialized')
    } catch (error) {
      logger.error(
        '[EmailQueue] Queue initialization failed. Emails will be sent inline.',
        error instanceof Error ? error : new Error(String(error))
      )
    }
  }

  async enqueue(job: EmailJob): Promise<void> {
    if (!this.queue || !this.isInitialized) {
      await deliverEmailJob(job)
      return
    }

    try {
      await this.queue.add(job)
    } catch (error) {
      logger.error(
        '[EmailQueue] Failed to enqueue email job, sending inline',
        error instanceof Error ? error : new Error(String(error))
      )
      await deliverEmailJob(job)
    }
  }

  async getQueueStats(): Promise<{
    waiting: number
    active: number
    completed: number
    failed: number
  } | null> {
    if (!this.queue) return null

    const [waiting, active, completed, failed] = await Promise.all([
      this.queue.getWaitingCount(),
      this.queue.getActiveCount(),
      this.queue.getCompletedCount(),
      this.queue.getFailedCount(),
    ])

    return { waiting, active, completed, failed }
  }

  async getLegacyMigrationStatus() {
    return this.queue ? this.queue.getLegacyMigrationStatus() : null
  }

  async close(): Promise<void> {
    if (this.queue) {
      await this.queue.close()
      this.isInitialized = false
    }
  }
}

export const emailQueue = new EmailQueueService()
export default emailQueue
