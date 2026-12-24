import { MfaService } from '../../src/services/MfaService'
import { prisma } from '../../src/config'
import speakeasy from 'speakeasy'
import QRCode from 'qrcode'

// Mock dependencies
jest.mock('../../src/prismaClient', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  },
}))

jest.mock('../../src/config', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  },
}))

jest.mock('speakeasy', () => ({
  generateSecret: jest.fn(),
  totp: {
    verify: jest.fn(),
  },
}))

jest.mock('qrcode', () => ({
  toDataURL: jest.fn(),
}))

describe('MfaService — Multi-Factor Authentication (TOTP)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('generateSecret', () => {
    it('generates a secret and QR code for a user', async () => {
      const mockSecret = {
        base32: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ',
        otpauth_url: 'otpauth://totp/LearningHub%20Admin%20(user%40example.com)?secret=HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ&issuer=LearningHub',
      }
      ;(speakeasy.generateSecret as jest.Mock).mockReturnValue(mockSecret)
      ;(QRCode.toDataURL as jest.Mock).mockResolvedValue('data:image/png;base64,mock-qr-code')
      ;(prisma.user.update as jest.Mock).mockResolvedValue({})

      const result = await MfaService.generateSecret('user-123', 'user@example.com')

      expect(result.secret).toBe('HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ')
      expect(result.qrCodeUrl).toBe('data:image/png;base64,mock-qr-code')
      expect(speakeasy.generateSecret).toHaveBeenCalledWith({
        name: 'LearningHub Admin (user@example.com)',
        length: 20,
      })
      expect(QRCode.toDataURL).toHaveBeenCalledWith(mockSecret.otpauth_url)
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: { mfaSecret: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ' },
      })
    })

    it('throws when secret generation fails to produce otpauth_url', async () => {
      ;(speakeasy.generateSecret as jest.Mock).mockReturnValue({ base32: 'SECRET', otpauth_url: undefined })

      await expect(MfaService.generateSecret('user-123', 'user@example.com')).rejects.toThrow(
        'Failed to generate MFA URL'
      )
    })

    it('uses correct issuer and account name format', async () => {
      const mockSecret = {
        base32: 'SECRET',
        otpauth_url: 'otpauth://totp/...',
      }
      ;(speakeasy.generateSecret as jest.Mock).mockReturnValue(mockSecret)
      ;(QRCode.toDataURL as jest.Mock).mockResolvedValue('data:image/png;base64,mock')
      ;(prisma.user.update as jest.Mock).mockResolvedValue({})

      await MfaService.generateSecret('user-456', 'admin@learninghub.com')

      expect(speakeasy.generateSecret).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'LearningHub Admin (admin@learninghub.com)',
        })
      )
    })
  })

  describe('verifyAndEnable', () => {
    it('returns true and enables MFA when token is valid and MFA not yet enabled', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ',
        mfaEnabled: false,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(true)
      ;(prisma.user.update as jest.Mock).mockResolvedValue({})

      const result = await MfaService.verifyAndEnable('user-123', '123456')

      expect(result).toBe(true)
      expect(speakeasy.totp.verify).toHaveBeenCalledWith({
        secret: 'HXDMVJECJJWSRB3HWIZR4IFUGFTMXBOZ',
        encoding: 'base32',
        token: '123456',
        window: 1,
      })
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-123' },
        data: { mfaEnabled: true },
      })
    })

    it('returns true but does not update user when MFA already enabled', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(true)

      const result = await MfaService.verifyAndEnable('user-123', '123456')

      expect(result).toBe(true)
      expect(prisma.user.update).not.toHaveBeenCalled()
    })

    it('returns false when user has no MFA secret', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: null,
        mfaEnabled: false,
      })

      const result = await MfaService.verifyAndEnable('user-123', '123456')

      expect(result).toBe(false)
      expect(speakeasy.totp.verify).not.toHaveBeenCalled()
    })

    it('returns false when user does not exist', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)

      const result = await MfaService.verifyAndEnable('non-existent', '123456')

      expect(result).toBe(false)
    })

    it('returns false when token is invalid', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: false,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(false)

      const result = await MfaService.verifyAndEnable('user-123', '000000')

      expect(result).toBe(false)
      expect(prisma.user.update).not.toHaveBeenCalled()
    })

    it('allows 1-step window for clock drift', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: false,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(true)

      await MfaService.verifyAndEnable('user-123', '123456')

      expect(speakeasy.totp.verify).toHaveBeenCalledWith(
        expect.objectContaining({ window: 1 })
      )
    })
  })

  describe('validateToken', () => {
    it('returns true when token is valid and MFA is enabled', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(true)

      const result = await MfaService.validateToken('user-123', '123456')

      expect(result).toBe(true)
      expect(speakeasy.totp.verify).toHaveBeenCalledWith({
        secret: 'SECRET',
        encoding: 'base32',
        token: '123456',
        window: 1,
      })
    })

    it('returns false when MFA is not enabled', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: false,
      })

      const result = await MfaService.validateToken('user-123', '123456')

      expect(result).toBe(false)
      expect(speakeasy.totp.verify).not.toHaveBeenCalled()
    })

    it('returns false when user has no MFA secret', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: null,
        mfaEnabled: true,
      })

      const result = await MfaService.validateToken('user-123', '123456')

      expect(result).toBe(false)
    })

    it('returns false when user does not exist', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)

      const result = await MfaService.validateToken('non-existent', '123456')

      expect(result).toBe(false)
    })

    it('returns false when token is invalid', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(false)

      const result = await MfaService.validateToken('user-123', '000000')

      expect(result).toBe(false)
    })

    it('allows 1-step window for clock drift', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        id: 'user-123',
        mfaSecret: 'SECRET',
        mfaEnabled: true,
      })
      ;(speakeasy.totp.verify as jest.Mock).mockReturnValue(true)

      await MfaService.validateToken('user-123', '123456')

      expect(speakeasy.totp.verify).toHaveBeenCalledWith(
        expect.objectContaining({ window: 1 })
      )
    })
  })
})