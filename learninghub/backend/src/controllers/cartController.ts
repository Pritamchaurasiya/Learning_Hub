/**
 * Cart Controller — Handles HTTP requests for the commerce cart.
 *
 * Security:
 * - All mutations require authentication (enforced by route middleware)
 * - Server computes order amounts (never trusts client-supplied amounts)
 * - Idempotency keys prevent duplicate orders
 * - Audit trail on every order creation
 */

import crypto from 'node:crypto'
import { Request, Response } from 'express'
import { cartService } from '../services/CartService'
import { AppError } from '../middleware/errorHandler'
import { asyncHandler } from '../utils/errorHandler'
import { sendSuccess, sendNotFound, sendError } from '../utils/responseHelper'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'

const IDEMPOTENCY_KEY_RE = /^[a-zA-Z0-9._:-]{1,128}$/

function resolveUserId(req: Request): string {
  if (req.user?.userId) return req.user.userId
  throw new AppError('Authentication required', 401)
}

export const getCart = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  const cart = await cartService.getCart(userId)
  sendSuccess(res, cart)
})

export const addToCart = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  const { course_id, quantity, course_title, price, original_price, thumbnail, instructor_name } =
    req.body

  if (!course_id || typeof course_id !== 'string') {
    sendError(res, 'course_id is required', 400, 'INVALID_INPUT')
    return
  }

  try {
    const cart = await cartService.addToCart(
      userId,
      course_id,
      course_title,
      price,
      original_price,
      thumbnail,
      instructor_name,
      quantity || 1
    )
    sendSuccess(res, cart, 'Item added to cart')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to add item'
    if (
      message.includes('already in your cart') ||
      message.includes('cannot exceed') ||
      message.includes('Invalid price') ||
      message.includes('Quantity must be between')
    ) {
      sendError(res, message, 400, 'CART_RULE_VIOLATION')
      return
    }
    throw err
  }
})

export const updateCartItem = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  const itemId = req.params.id as string
  const quantity = typeof req.body.quantity === 'number' ? req.body.quantity : 1

  if (quantity < 1) {
    sendError(res, 'Quantity must be at least 1', 400, 'INVALID_INPUT')
    return
  }

  try {
    const item = await cartService.updateItem(userId, itemId, quantity)
    if (!item) {
      sendNotFound(res, 'Cart item not found')
      return
    }
    sendSuccess(res, item, 'Cart item updated')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update item'
    sendError(res, message, 400, 'CART_UPDATE_FAILED')
  }
})

export const removeFromCart = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  const itemId = req.params.id as string

  try {
    const cart = await cartService.removeItem(userId, itemId)
    sendSuccess(res, cart, 'Item removed from cart')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to remove item'
    sendError(res, message, 400, 'CART_REMOVE_FAILED')
  }
})

export const clearCart = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  try {
    const cart = await cartService.clearCart(userId)
    sendSuccess(res, cart, 'Cart cleared')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to clear cart'
    sendError(res, message, 400, 'CART_CLEAR_FAILED')
  }
})

export const applyCoupon = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  const code = (req.body?.coupon_code || req.body?.code || '') as string

  if (!code.trim()) {
    sendError(res, 'Coupon code is required', 400, 'INVALID_INPUT')
    return
  }

  try {
    const result = await cartService.applyCoupon(userId, code)
    sendSuccess(res, result, 'Coupon applied successfully')
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Coupon application failed'
    sendError(res, message, 400, 'COUPON_INVALID')
  }
})

export const createOrder = asyncHandler(async (req: Request, res: Response) => {
  const userId = resolveUserId(req)
  const { gateway, course_id, idempotency_key, idempotencyKey } = req.body

  // SECURITY: Never trust client-supplied amounts.
  if (typeof req.body.amount === 'number') {
    logger.warn(
      '[cartController] Client attempted to supply custom amount — ignoring for security',
      {
        userId,
        clientAmount: req.body.amount,
      }
    )
  }

  // Validate idempotency key and namespace by userId to eliminate cross-user squatting/oracles.
  const rawIdemKey = idempotency_key ?? idempotencyKey
  if (
    rawIdemKey !== undefined &&
    (typeof rawIdemKey !== 'string' || !IDEMPOTENCY_KEY_RE.test(rawIdemKey.trim()))
  ) {
    sendError(res, 'Invalid idempotency key format', 400, 'INVALID_INPUT')
    return
  }
  const clientIdempotencyKey =
    typeof rawIdemKey === 'string' && rawIdemKey.trim() ? rawIdemKey.trim() : null
  const storedIdempotencyKey = clientIdempotencyKey
    ? `${userId}:${clientIdempotencyKey}`
    : `cart_${userId}_${crypto.randomUUID()}`
  const echoedIdempotencyKey = clientIdempotencyKey ?? storedIdempotencyKey

  // Check idempotent replay BEFORE empty-cart checks so retries after checkout still replay cleanly.
  if (clientIdempotencyKey) {
    const existingOrder = await prisma.order.findUnique({
      where: { idempotencyKey: storedIdempotencyKey },
      select: {
        id: true,
        userId: true,
        status: true,
        totalAmount: true,
        currency: true,
        paymentGateway: true,
        items: { take: 1, select: { courseId: true } },
      },
    })
    if (existingOrder && existingOrder.userId === userId) {
      sendSuccess(
        res,
        {
          order_id: existingOrder.id,
          status: existingOrder.status,
          amount: existingOrder.totalAmount,
          idempotent_replay: true,
          course_id: existingOrder.items[0]?.courseId ?? course_id,
          gateway: existingOrder.paymentGateway.toLowerCase(),
          currency: existingOrder.currency,
          idempotency_key: echoedIdempotencyKey,
        },
        'Order already exists (idempotent replay)'
      )
      return
    }
  }

  // Get the cart with server-computed totals
  let cart = await cartService.getCart(userId)
  if ((!cart || !cart.items || cart.items.length === 0) && course_id) {
    try {
      await cartService.addToCart(
        userId,
        course_id,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        1
      )
      cart = await cartService.getCart(userId)
    } catch {
      // If course is already in cart or add fails, proceed with existing cart
    }
  }

  if (!cart || !cart.items || cart.items.length === 0) {
    sendError(res, 'Cart is empty', 400, 'EMPTY_CART')
    return
  }

  const serverAmount = cart.total ?? 0

  if (serverAmount <= 0 && cart.subtotal > 0) {
    // Free after coupon — still valid
  } else if (serverAmount <= 0 && cart.subtotal <= 0) {
    sendError(res, 'Cart total is invalid', 400, 'INVALID_CART_TOTAL')
    return
  }

  const resolvedIdempotencyKey = echoedIdempotencyKey

  // Create order with items in a transaction
  const resolvedGateway = (gateway || 'razorpay').toUpperCase()
  const validGateways = ['RAZORPAY', 'STRIPE', 'MANUAL'] as const

  let order
  try {
    order = await prisma.$transaction(async (tx: any) => {
      const now = new Date()
      let verifiedDiscount = 0
      let verifiedCouponCode: string | null = null
      let verifiedTotal = Math.max(0, Math.round(cart.subtotal * 100) / 100)

      // Atomically validate and consume coupon inside transaction (prevents TOCTOU & over-redemption)
      if (cart.coupon_code) {
        const coupon = await tx.coupon.findUnique({
          where: { code: cart.coupon_code },
        })
        if (
          !coupon ||
          !coupon.isActive ||
          (coupon.expiresAt && coupon.expiresAt < now) ||
          (coupon.minOrderAmount !== null && cart.subtotal < coupon.minOrderAmount)
        ) {
          throw new AppError('Applied coupon is no longer valid', 409)
        }
        const consumed = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            isActive: true,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
            ...(coupon.maxUses !== null ? { currentUses: { lt: coupon.maxUses } } : {}),
          },
          data: { currentUses: { increment: 1 } },
        })
        if (!consumed.count) {
          throw new AppError('Coupon usage limit reached or expired', 409)
        }
        verifiedCouponCode = cart.coupon_code
        verifiedDiscount =
          coupon.discountType === 'PERCENTAGE'
            ? Math.round(cart.subtotal * (coupon.discountValue / 100) * 100) / 100
            : Math.round(coupon.discountValue * 100) / 100
        if (coupon.maxDiscountAmount !== null && verifiedDiscount > coupon.maxDiscountAmount) {
          verifiedDiscount = Math.round(coupon.maxDiscountAmount * 100) / 100
        }
        verifiedDiscount = Math.max(0, Math.min(verifiedDiscount, cart.subtotal))
        verifiedTotal = Math.max(0, Math.round((cart.subtotal - verifiedDiscount) * 100) / 100)
      }

      const newOrder = await tx.order.create({
        data: {
          userId,
          totalAmount: verifiedTotal,
          currency: cart.currency,
          status: 'PENDING_PAYMENT',
          paymentGateway: validGateways.includes(resolvedGateway as any)
            ? (resolvedGateway as any)
            : 'RAZORPAY',
          idempotencyKey: storedIdempotencyKey,
          couponCode: verifiedCouponCode,
          discountAmount: verifiedDiscount,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000), // 30 min expiry
          items: {
            create: cart.items.map(item => ({
              courseId: item.course.id,
              courseTitle: item.course.title,
              price: item.course.price,
              quantity: item.quantity,
            })),
          },
        },
        include: { items: true },
      })

      if (verifiedCouponCode) {
        const coupon = await tx.coupon.findUnique({ where: { code: verifiedCouponCode } })
        if (coupon) {
          await tx.couponUsage.create({
            data: {
              couponId: coupon.id,
              userId,
              orderId: newOrder.id,
            },
          })
        }
      }

      // Create audit log
      await tx.auditLog.create({
        data: {
          action: 'CREATE',
          userId,
          entityType: 'Order',
          entityId: newOrder.id,
          description: `Order created for ${cart.currency} ${verifiedTotal}`,
          severity: 'INFO',
          metadata: {
            totalAmount: verifiedTotal,
            itemCount: cart.items.length,
            gateway: resolvedGateway,
            couponCode: verifiedCouponCode,
          },
        },
      })

      return newOrder
    })
  } catch (err) {
    // Handle concurrent double-submit races on idempotencyKey vs CouponUsage accurately.
    const prismaErr = err as { code?: string; meta?: { target?: unknown } } | null
    if (prismaErr?.code === 'P2002') {
      const targetStr = String(prismaErr?.meta?.target ?? '')
      if (targetStr.includes('couponId') || targetStr.includes('coupon_usages')) {
        sendError(res, 'You have already used this coupon', 409, 'COUPON_ALREADY_USED')
        return
      }
      const raced = await prisma.order.findUnique({
        where: { idempotencyKey: storedIdempotencyKey },
        select: {
          id: true,
          userId: true,
          status: true,
          totalAmount: true,
          currency: true,
          paymentGateway: true,
          items: { take: 1, select: { courseId: true } },
        },
      })
      if (raced && raced.userId === userId) {
        sendSuccess(
          res,
          {
            order_id: raced.id,
            status: raced.status,
            amount: raced.totalAmount,
            idempotent_replay: true,
            course_id: raced.items[0]?.courseId ?? course_id,
            gateway: raced.paymentGateway.toLowerCase(),
            currency: raced.currency,
            idempotency_key: resolvedIdempotencyKey,
          },
          'Order already exists (idempotent replay)'
        )
        return
      }
      sendError(res, 'Order conflict — please retry with a fresh request', 409, 'CONFLICT')
      return
    }
    throw err
  }

  sendSuccess(
    res,
    {
      order_id: order.id,
      status: order.status,
      course_id: course_id || cart.items[0]?.course.id,
      gateway: gateway || 'razorpay',
      currency: cart.currency,
      amount: serverAmount,
      user_id: userId,
      created_at: order.createdAt.toISOString(),
      idempotency_key: resolvedIdempotencyKey,
    },
    'Payment order created. Awaiting payment gateway confirmation.'
  )
})
