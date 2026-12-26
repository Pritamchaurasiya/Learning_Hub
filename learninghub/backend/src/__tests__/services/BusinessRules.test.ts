/**
 * BusinessRules — Unit Tests
 * Tests the centralized business rule validation module.
 */

import { prisma } from '@/prismaClient'

// Mock prisma client
const mockPrisma = {
  cart: {
    findUnique: jest.fn(),
  },
  cartItem: {
    findFirst: jest.fn(),
  },
  enrollment: {
    findUnique: jest.fn(),
  },
  coupon: {
    findUnique: jest.fn(),
  },
  couponUsage: {
    findUnique: jest.fn(),
  },
  test: {
    findUnique: jest.fn(),
  },
  testResult: {
    count: jest.fn(),
    findFirst: jest.fn(),
  },
  certificate: {
    findFirst: jest.fn(),
  },
  dbSubscription: {
    findFirst: jest.fn(),
  },
  testAttemptAnswer: { upsert: jest.fn(), deleteMany: jest.fn() },
  $transaction: jest.fn((cb: any) => cb(mockPrisma)),
}

jest.mock('@/prismaClient', () => ({
  prisma: mockPrisma,
}))
jest.mock('../../prismaClient', () => ({
  prisma: mockPrisma,
}))

import {
  assertCartNotFull,
  assertCourseNotInCart,
  assertNotAlreadyEnrolled,
  assertCouponValid,
  assertCertificateEligible,
  assertCertificateNotDuplicate,
  assertMaxAttemptsNotExceeded,
  assertSubscriptionFeatureAccess,
  BusinessRuleError,
} from '../../services/BusinessRules'

describe('BusinessRules', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('assertCartNotFull', () => {
    it('should pass when cart is empty', async () => {
      ;(prisma.cart.findUnique as jest.Mock).mockResolvedValue(null)
      await expect(assertCartNotFull('user-1')).resolves.not.toThrow()
    })

    it('should pass when cart has fewer than max items', async () => {
      ;(prisma.cart.findUnique as jest.Mock).mockResolvedValue({
        items: [{ id: 'item-1' }],
      })
      await expect(assertCartNotFull('user-1')).resolves.not.toThrow()
    })

    it('should throw when cart is at max capacity', async () => {
      const mockItems = Array.from({ length: 20 }, (_, i) => ({ id: `item-${i}` }))
      ;(prisma.cart.findUnique as jest.Mock).mockResolvedValue({
        items: mockItems,
      })

      await expect(assertCartNotFull('user-1')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertCartNotFull('user-1')).rejects.toThrow(
        'Cart cannot exceed 20 items',
      )
    })
  })

  describe('assertCourseNotInCart', () => {
    it('should pass when course not in cart', async () => {
      ;(prisma.cartItem.findFirst as jest.Mock).mockResolvedValue(null)
      await expect(assertCourseNotInCart('user-1', 'course-1')).resolves.not.toThrow()
    })

    it('should throw when course already in cart', async () => {
      ;(prisma.cartItem.findFirst as jest.Mock).mockResolvedValue({ id: 'item-1' })
      await expect(assertCourseNotInCart('user-1', 'course-1')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertCourseNotInCart('user-1', 'course-1')).rejects.toThrow(
        'This course is already in your cart',
      )
    })
  })

  describe('assertNotAlreadyEnrolled', () => {
    it('should pass when not enrolled', async () => {
      ;(prisma.enrollment.findUnique as jest.Mock).mockResolvedValue(null)
      await expect(assertNotAlreadyEnrolled('user-1', 'course-1')).resolves.not.toThrow()
    })

    it('should pass when enrolled but not active', async () => {
      ;(prisma.enrollment.findUnique as jest.Mock).mockResolvedValue({
        status: 'CANCELLED',
      })
      await expect(assertNotAlreadyEnrolled('user-1', 'course-1')).resolves.not.toThrow()
    })

    it('should throw when already enrolled and active', async () => {
      ;(prisma.enrollment.findUnique as jest.Mock).mockResolvedValue({
        status: 'ACTIVE',
      })
      await expect(assertNotAlreadyEnrolled('user-1', 'course-1')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertNotAlreadyEnrolled('user-1', 'course-1')).rejects.toThrow(
        'You are already enrolled in this course',
      )
    })
  })

  describe('assertCouponValid', () => {
    it('should throw when coupon not found', async () => {
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null)
      await expect(assertCouponValid('INVALID', 'user-1', 100)).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertCouponValid('INVALID', 'user-1', 100)).rejects.toThrow(
        'Invalid coupon code',
      )
    })

    it('should throw when coupon is inactive', async () => {
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        isActive: false,
      })
      await expect(assertCouponValid('INACTIVE', 'user-1', 100)).rejects.toThrow(
        BusinessRuleError,
      )
    })

    it('should throw when coupon expired', async () => {
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        isActive: true,
        expiresAt: new Date(Date.now() - 86400000),
      })
      await expect(assertCouponValid('EXPIRED', 'user-1', 100)).rejects.toThrow(
        BusinessRuleError,
      )
    })

    it('should throw when coupon usage limit reached', async () => {
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        isActive: true,
        expiresAt: null,
        maxUses: 10,
        currentUses: 10,
      })
      await expect(assertCouponValid('LIMIT', 'user-1', 100)).rejects.toThrow(
        BusinessRuleError,
      )
    })

    it('should throw when user already used coupon', async () => {
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        isActive: true,
        maxUses: null,
        currentUses: 0,
      })
      ;(prisma.couponUsage.findUnique as jest.Mock).mockResolvedValue({ id: 'usage-1' })
      await expect(assertCouponValid('USED', 'user-1', 100)).rejects.toThrow(
        BusinessRuleError,
      )
    })

    it('should throw when minimum order amount not met', async () => {
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        isActive: true,
        maxUses: null,
        currentUses: 0,
        minOrderAmount: 100,
      })
      ;(prisma.couponUsage.findUnique as jest.Mock).mockResolvedValue(null)
      await expect(assertCouponValid('MIN_AMOUNT', 'user-1', 50)).rejects.toThrow(
        BusinessRuleError,
      )
    })

    it('should return coupon data when valid', async () => {
      const mockCoupon = {
        id: 'coupon-1',
        isActive: true,
        expiresAt: null,
        maxUses: null,
        currentUses: 0,
        minOrderAmount: null,
        discountType: 'PERCENTAGE',
        discountValue: 20,
        maxDiscountAmount: 50,
      }
      ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue(mockCoupon)
      ;(prisma.couponUsage.findUnique as jest.Mock).mockResolvedValue(null)

      const result = await assertCouponValid('VALID', 'user-1', 100)
      expect(result).toEqual({
        couponId: 'coupon-1',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        maxDiscountAmount: 50,
      })
    })
  })

  describe('assertCertificateEligible', () => {
    it('should return test title when user has completed and passed test', async () => {
      ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue({
        id: 'result-1',
        test: { title: 'Test Title' },
      })
      ;(prisma.enrollment.findUnique as jest.Mock).mockResolvedValue(null)

      const result = await assertCertificateEligible('user-1', 'course-1')
      expect(result).toEqual({ testTitle: 'Test Title', testResultId: 'result-1' })
    })

    it('should return course completion when enrollment completed', async () => {
      ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue(null)
      ;(prisma.enrollment.findUnique as jest.Mock).mockResolvedValue({
        completedAt: new Date(),
      })

      const result = await assertCertificateEligible('user-1', 'course-1')
      expect(result).toEqual({ testTitle: 'Course Completion', testResultId: null })
    })

    it('should throw when not eligible', async () => {
      ;(prisma.testResult.findFirst as jest.Mock).mockResolvedValue(null)
      ;(prisma.enrollment.findUnique as jest.Mock).mockResolvedValue({
        completedAt: null,
      })

      await expect(assertCertificateEligible('user-1', 'course-1')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertCertificateEligible('user-1', 'course-1')).rejects.toThrow(
        'You must complete and pass the course/test before a certificate can be issued',
      )
    })
  })

  describe('assertCertificateNotDuplicate', () => {
    it('should pass when no existing certificate', async () => {
      ;(prisma.certificate.findFirst as jest.Mock).mockResolvedValue(null)
      await expect(assertCertificateNotDuplicate('user-1', 'course-1')).resolves.not.toThrow()
    })

    it('should throw when certificate already exists', async () => {
      ;(prisma.certificate.findFirst as jest.Mock).mockResolvedValue({ id: 'cert-1' })
      await expect(assertCertificateNotDuplicate('user-1', 'course-1')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertCertificateNotDuplicate('user-1', 'course-1')).rejects.toThrow(
        'A certificate has already been issued for this course',
      )
    })
  })

  describe('assertMaxAttemptsNotExceeded', () => {
    it('should return next attempt number when no max attempts set', async () => {
      ;(prisma.test.findUnique as jest.Mock).mockResolvedValue({
        maxAttempts: null,
      })
      ;(prisma.testResult.count as jest.Mock).mockResolvedValue(2)
      const attempt = await assertMaxAttemptsNotExceeded('user-1', 'test-1')
      expect(attempt).toBe(3)
    })

    it('should return next attempt number when max attempts not reached', async () => {
      ;(prisma.test.findUnique as jest.Mock).mockResolvedValue({
        maxAttempts: 3,
      })
      ;(prisma.testResult.count as jest.Mock).mockResolvedValue(1)
      const attempt = await assertMaxAttemptsNotExceeded('user-1', 'test-1')
      expect(attempt).toBe(2)
    })

    it('should throw when max attempts exceeded', async () => {
      ;(prisma.test.findUnique as jest.Mock).mockResolvedValue({
        maxAttempts: 3,
      })
      ;(prisma.testResult.count as jest.Mock).mockResolvedValue(3)
      await expect(assertMaxAttemptsNotExceeded('user-1', 'test-1')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertMaxAttemptsNotExceeded('user-1', 'test-1')).rejects.toThrow(
        'Maximum 3 attempts allowed for this test',
      )
    })

    it('should throw when test not found', async () => {
      ;(prisma.test.findUnique as jest.Mock).mockResolvedValue(null)
      await expect(assertMaxAttemptsNotExceeded('user-1', 'non-existent')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertMaxAttemptsNotExceeded('user-1', 'non-existent')).rejects.toThrow(
        'Test not found',
      )
    })
  })

  describe('assertSubscriptionFeatureAccess', () => {
    it('should pass when user has required tier', async () => {
      ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue({
        tier: { slug: 'pro' },
      })
      await expect(assertSubscriptionFeatureAccess('user-1', 'pro')).resolves.not.toThrow()
    })

    it('should pass when user tier exceeds required tier', async () => {
      ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue({
        tier: { slug: 'tests-a-plus' },
      })
      await expect(assertSubscriptionFeatureAccess('user-1', 'pro')).resolves.not.toThrow()
    })

    it('should pass for free tier when free required', async () => {
      ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue({
        tier: { slug: 'free' },
      })
      await expect(assertSubscriptionFeatureAccess('user-1', 'free')).resolves.not.toThrow()
    })

    it('should throw when user tier below required', async () => {
      ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue({
        tier: { slug: 'free' },
      })
      await expect(assertSubscriptionFeatureAccess('user-1', 'pro')).rejects.toThrow(
        BusinessRuleError,
      )
      await expect(assertSubscriptionFeatureAccess('user-1', 'pro')).rejects.toThrow(
        'This feature requires a pro subscription',
      )
    })

    it('should throw when user has no subscription and pro required', async () => {
      ;(prisma.dbSubscription.findFirst as jest.Mock).mockResolvedValue(null)
      await expect(assertSubscriptionFeatureAccess('user-1', 'pro')).rejects.toThrow(
        BusinessRuleError,
      )
    })
  })

  describe('BusinessRuleError', () => {
    it('should create error with message and code', () => {
      const error = new BusinessRuleError('Test message', 'TEST_CODE')
      expect(error.message).toBe('Test message')
      expect(error.code).toBe('TEST_CODE')
      expect(error.name).toBe('BusinessRuleError')
    })

    it('should be instance of Error', () => {
      const error = new BusinessRuleError('Test message', 'TEST_CODE')
      expect(error instanceof Error).toBe(true)
    })
  })
})