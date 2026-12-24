import { cartService } from '../../src/services/CartService'
import { contestService } from '../../src/services/ContestService'
import { prisma } from '../../src/prismaClient'

describe('CartService & ContestService', () => {
  describe('CartService', () => {
    let inMemoryCart: any
    let inMemoryItems: any[]

    beforeEach(() => {
      inMemoryItems = [
        {
          id: 'item-test-1',
          cartId: 'cart-1',
          courseId: 'crs-python-basics',
          courseTitle: 'Python Basics',
          courseThumbnail: null,
          instructorName: 'Guido',
          price: 30,
          originalPrice: 60,
          quantity: 1,
          addedAt: new Date(),
        },
      ]

      inMemoryCart = {
        id: 'cart-1',
        userId: 'user-cart-1',
        currency: 'USD',
        subtotal: 30,
        discount: 0,
        total: 30,
        couponCode: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        items: inMemoryItems,
      }

      ;(prisma.cart.upsert as jest.Mock).mockImplementation(async () => ({
        ...inMemoryCart,
        items: inMemoryItems,
      }))

      ;(prisma.cart.findUnique as jest.Mock).mockImplementation(async () => ({
        ...inMemoryCart,
        items: inMemoryItems,
      }))

      ;(prisma.cart.update as jest.Mock).mockImplementation(async (args: any) => {
        Object.assign(inMemoryCart, args.data)
        return { ...inMemoryCart, items: inMemoryItems }
      })

      ;(prisma.cartItem.findFirst as jest.Mock).mockImplementation(async (args: any) => {
        return inMemoryItems.find(i => i.id === args.where?.id) || null
      })

      ;(prisma.cartItem.findMany as jest.Mock).mockImplementation(async () => {
        return inMemoryItems
      })

      ;(prisma.cartItem.create as jest.Mock).mockImplementation(async (args: any) => {
        const newItem = {
          id: 'item-test-' + (inMemoryItems.length + 1),
          ...args.data,
          addedAt: new Date(),
        }
        inMemoryItems.push(newItem)
        return newItem
      })

      ;(prisma.cartItem.update as jest.Mock).mockImplementation(async (args: any) => {
        const item = inMemoryItems.find(i => i.id === args.where?.id)
        if (item) Object.assign(item, args.data)
        return item
      })

      ;(prisma.cartItem.deleteMany as jest.Mock).mockImplementation(async (args: any) => {
        const idx = inMemoryItems.findIndex(i => i.id === args.where?.id)
        if (idx !== -1) inMemoryItems.splice(idx, 1)
        return { count: 1 }
      })
    })

    it('should get default cart for new user', async () => {
      const cart = await cartService.getCart('user-cart-1')
      expect(cart).toBeDefined()
      expect(cart.items.length).toBeGreaterThan(0)
      expect(cart.total).toBe(cart.subtotal - cart.discount)
    })

    it('should add item to cart and recalculate totals', async () => {
      const cart = await cartService.addToCart(
        'user-cart-1',
        'crs-python-advanced',
        'Python Advanced',
        49.99,
        99.99,
        undefined,
        undefined,
        2
      )
      expect(cart.items.some(i => i.course.id === 'crs-python-advanced')).toBe(true)
      expect(cart.total).toBeGreaterThan(0)
    })

    it('should update cart item quantity', async () => {
      const cart = await cartService.getCart('user-cart-1')
      const firstItemId = cart.items[0].id
      const updatedItem = await cartService.updateItem('user-cart-1', firstItemId, 5)
      expect(updatedItem).toBeDefined()
      expect(updatedItem?.quantity).toBe(5)
    })

    it('should remove item from cart', async () => {
      const cart = await cartService.getCart('user-cart-1')
      const countBefore = cart.items.length
      const firstItemId = cart.items[0].id
      const updatedCart = await cartService.removeItem('user-cart-1', firstItemId)
      expect(updatedCart.items.length).toBe(countBefore - 1)
    })
  })

  describe('ContestService', () => {
    const published = {
      id: 'c1',
      title: 'Sprint',
      isPublished: true,
      difficulty: 'MIXED',
      startTime: new Date(0),
      endTime: new Date(Date.now() + 3600000),
      freezeMinutes: 15,
      _count: { participants: 0 },
      participants: [],
    }

    it('distinguishes an empty catalog from an unavailable database', async () => {
      ;(prisma.contest.findMany as jest.Mock)
        .mockResolvedValueOnce([])
        .mockRejectedValueOnce(new Error('offline'))
      await expect(contestService.getContests()).resolves.toEqual([])
      await expect(contestService.getContests()).rejects.toThrow('offline')
    })

    it('shows real published contests and does not invent a missing detail', async () => {
      ;(prisma.contest.findFirst as jest.Mock)
        .mockResolvedValueOnce(published)
        .mockResolvedValueOnce(null)
      expect(await contestService.getContestById('c1')).toMatchObject({
        title: 'Sprint',
        is_registered: false,
      })
      await expect(contestService.getContestById('contest-2026-w1')).resolves.toBeNull()
    })

    it('does not populate empty leaderboards or infer an extra page', async () => {
      ;(prisma.contest.findFirst as jest.Mock).mockResolvedValue(published)
      ;(prisma.contestParticipant.findMany as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ user: { username: 'Sam' }, score: 9, solvedCount: 3 }])
      expect((await contestService.getLeaderboardPaginated('c1')).data).toEqual([])
      const result = await contestService.getLeaderboardPaginated('c1', 2, 1)
      expect(result.data[0]).toMatchObject({ rank: 2, user: 'Sam' })
      expect(result.meta.hasNext).toBe(false)
      expect(result.meta.is_frozen).toBe(false)
    })

    it('withholds live scores while a contest leaderboard is frozen', async () => {
      const frozen = {
        ...published,
        startTime: new Date(Date.now() - 3600000),
        endTime: new Date(Date.now() + 5 * 60_000),
        freezeMinutes: 15,
      }
      ;(prisma.contest.findFirst as jest.Mock).mockResolvedValue(frozen)
      ;(prisma.contestParticipant.findMany as jest.Mock).mockClear()
      const result = await contestService.getLeaderboardPaginated('c1', 1, 20)
      expect(result.data).toEqual([])
      expect(result.meta.is_frozen).toBe(true)
      expect(prisma.contestParticipant.findMany).not.toHaveBeenCalled()
    })

    it('throws 404 for a missing or unpublished contest leaderboard', async () => {
      ;(prisma.contest.findFirst as jest.Mock).mockResolvedValue(null)
      await expect(contestService.getLeaderboardPaginated('missing', 1, 20)).rejects.toMatchObject({
        statusCode: 404,
      })
    })

    it('requires a published, open contest and a saved registration', async () => {
      ;(prisma.contest.findFirst as jest.Mock)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ ...published, endTime: new Date(0) })
        .mockResolvedValue(published)
      await expect(contestService.register('missing', 'u')).rejects.toMatchObject({
        statusCode: 404,
      })
      await expect(contestService.register('closed', 'u')).rejects.toMatchObject({
        statusCode: 409,
      })
      ;(prisma.contestParticipant.createMany as jest.Mock)
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 })
        .mockRejectedValueOnce(new Error('offline'))
      ;(prisma.contestParticipant.findUniqueOrThrow as jest.Mock).mockResolvedValue({ id: 'p1' })
      expect(await contestService.register('c1', 'u')).toMatchObject({
        created: true,
        participantId: 'p1',
        contest: { is_registered: true },
      })
      expect(await contestService.register('c1', 'u')).toMatchObject({
        created: false,
        participantId: 'p1',
      })
      await expect(contestService.register('c1', 'u')).rejects.toThrow('offline')
    })

    it('does not acknowledge unsaved proctor events', async () => {
      ;(prisma.contestParticipant.findFirst as jest.Mock).mockResolvedValue({ id: 'p1' })
      ;(prisma.contestProctorEvent.create as jest.Mock).mockRejectedValue(new Error('offline'))
      await expect(contestService.logProctorEvent('c1', 'u', 'TAB_SWITCH')).rejects.toThrow(
        'offline'
      )
    })
  })
})
