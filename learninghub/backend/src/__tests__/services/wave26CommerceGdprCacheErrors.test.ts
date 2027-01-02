/**
 * Wave 26 Regression Tests
 * Covers: utils/errorHandler AppError identity, pagination cap, gdprController,
 * cartController IDOR/idempotency/coupon races, CartService stale coupon, redisCacheMiddleware
 */
import bcrypt from 'bcryptjs'
import { Request, Response } from 'express'
import { AppError as MiddlewareAppError } from '../../middleware/errorHandler'
import { AppError as UtilsAppError } from '../../utils/errorHandler'
import { getPaginationParams } from '../../utils/pagination'
import { deleteUserAccount } from '../../controllers/gdprController'
import { createOrder } from '../../controllers/cartController'
import { CartService } from '../../services/CartService'
import { redisCacheMiddleware, invalidateCache } from '../../middleware/redisCacheMiddleware'
import { prisma } from '../../prismaClient'
import { cacheService } from '../../services/CacheService'
import { cartService } from '../../services/CartService'

jest.mock('../../prismaClient', () => ({
  prisma: {
    user: { findUnique: jest.fn(), update: jest.fn() },
    refreshToken: { updateMany: jest.fn() },
    userSession: { updateMany: jest.fn() },
    order: { findUnique: jest.fn(), create: jest.fn() },
    coupon: { findUnique: jest.fn(), updateMany: jest.fn() },
    couponUsage: { create: jest.fn() },
    passwordResetToken: { deleteMany: jest.fn() },
    verificationToken: { deleteMany: jest.fn() },
    firebaseIdentity: { deleteMany: jest.fn() },
    auditLog: { create: jest.fn() },
    cart: { findUnique: jest.fn(), update: jest.fn() },
    cartItem: { findMany: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}))

jest.mock('../../services/CartService', () => {
  const actual = jest.requireActual('../../services/CartService') as {
    CartService: typeof CartService
  }
  return {
    CartService: actual.CartService,
    cartService: {
      getCart: jest.fn(),
      addToCart: jest.fn(),
      updateItem: jest.fn(),
      removeItem: jest.fn(),
      clearCart: jest.fn(),
      applyCoupon: jest.fn(),
    },
  }
})

jest.mock('../../middleware/authMiddleware', () => ({
  invalidateUserAccountStatus: jest.fn(async (userId: string) => {
    const { cacheService: cs } = jest.requireMock('../../services/CacheService') as {
      cacheService: { delete: (k: string) => Promise<void> }
    }
    await cs.delete(`auth:user:${userId}`)
  }),
}))

jest.mock('../../services/CacheService', () => ({
  cacheService: {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    deletePattern: jest.fn().mockResolvedValue(undefined),
    generateKey: jest.fn((...parts: unknown[]) => `v1:${parts.filter(p => p != null).join(':')}`),
    userKey: jest.fn((id: string) => `v1:user:${id}`),
  },
}))

jest.mock('../../utils/logger', () => ({
  __esModule: true,
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn(), audit: jest.fn() },
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  audit: jest.fn(),
}))

function createMockRes() {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json })
  const clearCookie = jest.fn()
  const setHeader = jest.fn()
  return {
    res: { status, json, clearCookie, setHeader, statusCode: 200, headersSent: false } as unknown as Response,
    status,
    json,
    clearCookie,
    setHeader,
  }
}

describe('Wave 26 Error Identity, Pagination, GDPR, Commerce & Cache Middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(prisma.$transaction as jest.Mock).mockImplementation(async (arg: unknown) => {
      if (Array.isArray(arg)) return Promise.all(arg)
      return (arg as (tx: typeof prisma) => unknown)(prisma)
    })
  })

  it('re-exports the canonical MiddlewareAppError class from utils/errorHandler', () => {
    expect(UtilsAppError).toBe(MiddlewareAppError)
    expect(new MiddlewareAppError('boom', 409) instanceof UtilsAppError).toBe(true)
  })

  it('caps huge page values in getPaginationParams to prevent OFFSET DoS', () => {
    const res = getPaginationParams({ page: '999999999', limit: '50' })
    expect(res.page).toBe(100_000)
    expect(res.limit).toBe(50)
    expect(res.skip).toBe(99_999 * 50)
  })

  it('GDPR deleteUserAccount rejects non-string password, revokes sessions, blacklists user, clears cookies & MFA', async () => {
    const { res: r1, status: s1 } = createMockRes()
    await deleteUserAccount(
      { user: { userId: 'u1' }, body: { password: ['not-a-string'] }, headers: {} } as unknown as Request,
      r1,
      jest.fn()
    )
    expect(s1).toHaveBeenCalledWith(400)

    const hash = await bcrypt.hash('CorrectHorse!99', 4)
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({ id: 'u1', password: hash })
    ;(prisma.refreshToken.updateMany as jest.Mock).mockResolvedValue({ count: 2 })
    ;(prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
    ;(prisma.passwordResetToken.deleteMany as jest.Mock).mockResolvedValue({ count: 0 })
    ;(prisma.verificationToken.deleteMany as jest.Mock).mockResolvedValue({ count: 0 })
    ;(prisma.firebaseIdentity.deleteMany as jest.Mock).mockResolvedValue({ count: 0 })
    ;(prisma.user.update as jest.Mock).mockResolvedValue({ id: 'u1' })

    const { res: r2, status: s2, clearCookie } = createMockRes()
    await deleteUserAccount(
      { user: { userId: 'u1' }, body: { password: 'CorrectHorse!99' }, headers: {} } as unknown as Request,
      r2,
      jest.fn()
    )
    expect(s2).toHaveBeenCalledWith(200)
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', revokedAt: null } })
    )
    expect(prisma.userSession.updateMany).toHaveBeenCalled()
    expect(prisma.firebaseIdentity.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } })
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          mfaEnabled: false,
          mfaSecret: null,
          dateOfBirth: null,
          password: '',
          email: 'deleted-u1@anonymized.local',
        }),
      })
    )
    const { getUserBlacklistTtlSeconds } = jest.requireActual(
      '../../config/security'
    ) as typeof import('../../config/security')
    expect(cacheService.set).toHaveBeenCalledWith(
      'bl:user:u1',
      expect.any(Number),
      getUserBlacklistTtlSeconds(86_400)
    )
    expect(cacheService.delete).toHaveBeenCalledWith('v1:user:u1')
    expect(cacheService.delete).toHaveBeenCalledWith('auth:user:u1')
    expect(clearCookie).toHaveBeenCalled()
  })

  it('cartController.createOrder namespaces idempotency keys per user and rejects malformed keys', async () => {
    ;(cartService.getCart as jest.Mock).mockResolvedValue({
      id: 'c1',
      currency: 'USD',
      subtotal: 50,
      discount: 0,
      total: 50,
      coupon_code: null,
      items: [{ id: 'i1', quantity: 1, course: { id: 'crs1', title: 'Course', price: 50 } }],
    })

    const { res: rBad, status: sBad } = createMockRes()
    await createOrder(
      { user: { userId: 'u2' }, body: { idempotency_key: 'bad key with spaces!' } } as unknown as Request,
      rBad,
      jest.fn()
    )
    expect(sBad).toHaveBeenCalledWith(400)

    ;(prisma.order.findUnique as jest.Mock).mockResolvedValue(null)
    ;(prisma.order.create as jest.Mock).mockResolvedValue({
      id: 'ord-u2',
      status: 'PENDING_PAYMENT',
      createdAt: new Date(),
      items: [{ courseId: 'crs1' }],
    })
    const { res: rOk, status: sOk, json: jOk } = createMockRes()
    await createOrder(
      { user: { userId: 'u2' }, body: { idempotency_key: 'shared-key-1' } } as unknown as Request,
      rOk,
      jest.fn()
    )
    expect(prisma.order.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { idempotencyKey: 'u2:shared-key-1' } })
    )
    expect(sOk).toHaveBeenCalledWith(200)
    expect(jOk.mock.calls[0][0].data.idempotency_key).toBe('shared-key-1')
  })

  it('cartController.createOrder enforces coupon maxUses atomically and handles P2002 replay & CouponUsage conflict', async () => {
    ;(cartService.getCart as jest.Mock).mockResolvedValue({
      id: 'c1',
      currency: 'USD',
      subtotal: 50,
      discount: 10,
      total: 40,
      coupon_code: 'SAVE10',
      items: [{ id: 'i1', quantity: 1, course: { id: 'crs1', title: 'Course', price: 50 } }],
    })
    ;(prisma.order.findUnique as jest.Mock).mockResolvedValueOnce(null)
    ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'cp1',
      isActive: true,
      expiresAt: null,
      maxUses: 1,
      minOrderAmount: 10,
      discountType: 'FIXED',
      discountValue: 10,
      maxDiscountAmount: null,
    })
    ;(prisma.coupon.updateMany as jest.Mock).mockResolvedValue({ count: 0 })

    const { res, status } = createMockRes()
    await createOrder(
      { user: { userId: 'u1' }, body: { idempotency_key: 'idem-coupon-1' } } as unknown as Request,
      res,
      jest.fn()
    )
    expect(status).toHaveBeenCalledWith(409)

    // P2002 on coupon_usages returns explicit COUPON_ALREADY_USED 409
    ;(prisma.order.findUnique as jest.Mock).mockResolvedValueOnce(null)
    ;(prisma.coupon.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
    ;(prisma.order.create as jest.Mock).mockRejectedValueOnce(
      Object.assign(new Error('dup'), { code: 'P2002', meta: { target: ['couponId', 'userId'] } })
    )
    const { res: rC, status: sC, json: jC } = createMockRes()
    await createOrder(
      { user: { userId: 'u1' }, body: { idempotency_key: 'idem-coupon-2' } } as unknown as Request,
      rC,
      jest.fn()
    )
    expect(sC).toHaveBeenCalledWith(409)
    expect(jC.mock.calls[0][0].code).toBe('COUPON_ALREADY_USED')

    // Replay returns persisted order metadata even when cart is empty
    ;(cartService.getCart as jest.Mock).mockResolvedValueOnce({ items: [] })
    ;(prisma.order.findUnique as jest.Mock).mockResolvedValueOnce({
      id: 'ord-saved',
      userId: 'u1',
      status: 'PAID',
      totalAmount: 40,
      currency: 'INR',
      paymentGateway: 'STRIPE',
      items: [{ courseId: 'crs-persisted' }],
    })
    const { res: rR, status: sR, json: jR } = createMockRes()
    await createOrder(
      { user: { userId: 'u1' }, body: { idempotency_key: 'idem-replay-1', gateway: 'razorpay' } } as unknown as Request,
      rR,
      jest.fn()
    )
    expect(sR).toHaveBeenCalledWith(200)
    expect(jR.mock.calls[0][0].data).toMatchObject({
      order_id: 'ord-saved',
      gateway: 'stripe',
      currency: 'INR',
      course_id: 'crs-persisted',
      idempotent_replay: true,
    })
  })

  it('CartService clears stale coupon when subtotal falls below minOrderAmount and rejects fractional/NaN quantity in addToCart & updateItem', async () => {
    const svc = new CartService()
    await expect(svc.updateItem('u1', 'i1', 2.5)).rejects.toThrow('Quantity must be between 1 and 10')
    ;(prisma.cart.upsert as jest.Mock) = jest.fn().mockResolvedValue({ id: 'cart-1', items: [] })
    await expect(
      svc.addToCart('u1', 'ext-1', 'Ext', 10, undefined, undefined, undefined, 2.5)
    ).rejects.toThrow('Quantity must be between 1 and 10')

    ;(prisma.cart.findUnique as jest.Mock)
      .mockResolvedValueOnce({ id: 'cart-1', userId: 'u1' })
      .mockResolvedValueOnce({ discount: 40, couponCode: 'BIG40' })
    ;(prisma.cartItem.deleteMany as jest.Mock).mockResolvedValue({ count: 1 })
    ;(prisma.cartItem.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'i-left',
        courseId: 'crs2',
        courseTitle: 'Small',
        courseThumbnail: null,
        instructorName: null,
        price: 20,
        originalPrice: null,
        quantity: 1,
        addedAt: new Date(),
      },
    ])
    ;(prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      code: 'BIG40',
      isActive: true,
      expiresAt: null,
      minOrderAmount: 50,
      discountType: 'FIXED',
      discountValue: 40,
      maxDiscountAmount: null,
    })
    ;(prisma.cart.update as jest.Mock).mockImplementation(async ({ data }) => ({
      id: 'cart-1',
      userId: 'u1',
      currency: 'USD',
      createdAt: new Date(),
      updatedAt: new Date(),
      items: [],
      ...data,
    }))

    const updated = await svc.removeItem('u1', 'i-big')
    expect(updated.discount).toBe(0)
    expect(updated.coupon_code).toBeNull()
    expect(updated.total).toBe(20)
  })

  it('redisCacheMiddleware hashes long URLs and invalidateCache invokes deletePattern', async () => {
    const mw = redisCacheMiddleware(60)
    const { res } = createMockRes()
    const next = jest.fn()
    await mw(
      { method: 'GET', originalUrl: `/api/v1/tests?q=${'x'.repeat(250)}`, user: { userId: 'u1' } } as unknown as Request,
      res,
      next
    )
    const key = (cacheService.get as jest.Mock).mock.calls[0][0] as string
    expect(key.length).toBeLessThan(120)
    expect(next).toHaveBeenCalled()

    await invalidateCache('http:/api/v1/tests*')
    expect(cacheService.deletePattern).toHaveBeenCalledWith('http:/api/v1/tests*')
  })
})
