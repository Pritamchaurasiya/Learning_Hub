import { emailQueue } from '../../services/EmailQueue'
import { emailService } from '../../services/EmailService'

jest.mock('../../services/EmailService', () => ({
  emailService: {
    sendInline: jest.fn(),
    sendVerificationEmail: jest.fn(),
    sendPasswordResetEmail: jest.fn(),
    sendWelcomeEmail: jest.fn(),
    sendContestNotification: jest.fn(),
    sendSubscriptionConfirmation: jest.fn(),
  },
}))

describe('email queue without Redis', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('dispatches verification with its token', async () => {
    jest.mocked(emailService.sendVerificationEmail).mockResolvedValue(true)
    await emailQueue.enqueue({
      type: 'verification',
      to: 'student@example.invalid',
      templateData: { token: 'verification-token', username: 'Student' },
    })
    expect(emailService.sendVerificationEmail).toHaveBeenCalledWith(
      'student@example.invalid',
      'verification-token',
      'Student'
    )
    expect(emailService.sendInline).not.toHaveBeenCalled()
  })

  it('restores serialized contest dates and rejects invalid template data', async () => {
    jest.mocked(emailService.sendContestNotification).mockResolvedValue(true)
    await emailQueue.enqueue({
      type: 'contestNotification',
      to: 'student@example.invalid',
      templateData: { contestTitle: 'Practice', startTime: '2026-12-22T10:00:00Z' },
    })
    expect(emailService.sendContestNotification).toHaveBeenCalledWith(
      'student@example.invalid',
      'Practice',
      new Date('2026-12-22T10:00:00Z'),
      undefined
    )
    await expect(
      emailQueue.enqueue({ type: 'passwordReset', to: 'student@example.invalid', templateData: {} })
    ).rejects.toThrow()
  })

  it('reports failed inline delivery', async () => {
    jest.mocked(emailService.sendInline).mockResolvedValue(false)
    await expect(
      emailQueue.enqueue({
        type: 'send',
        options: { to: 'student@example.invalid', subject: 'Notice', html: '<p>Notice</p>' },
      })
    ).rejects.toThrow('Email delivery failed')
  })
})
