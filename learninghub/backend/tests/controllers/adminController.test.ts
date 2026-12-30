import { Request, Response } from 'express'
import { mockDeep, DeepMockProxy } from 'jest-mock-extended'
import {
  getDashboardStats,
  getUsers,
  updateUserRole,
  deleteUser,
  getSystemStatus,
} from '../../src/controllers/adminController'
import { prisma } from '../../src/prismaClient'
import { getUserBlacklistTtlSeconds } from '../../src/config/security'
import { createUser, createAdmin } from '../factories/user.factory'

jest.mock('../../src/middleware/authMiddleware', () => ({
  invalidateUserAccountStatus: jest.fn().mockResolvedValue(undefined),
}))

jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    userKey: (id: string) => `v1:user:${id}`,
    delete: jest.fn().mockResolvedValue(undefined),
    set: jest.fn().mockResolvedValue(undefined),
  },
}))

// Mock logger - jest.mock is hoisted, so the factory creates mocks inline
jest.mock('../../src/utils/logger', () => {
  const log = {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
    audit: jest.fn(),
  }
  return { __esModule: true, logger: log, default: log }
})

describe('AdminController', () => {
  let mockReq: DeepMockProxy<Request>
  let mockRes: DeepMockProxy<Response>
  let jsonMock: jest.Mock
  let statusMock: jest.Mock

  beforeEach(() => {
    jsonMock = jest.fn().mockReturnThis()
    statusMock = jest.fn().mockReturnValue({ json: jsonMock })
    mockReq = mockDeep<Request>()
    mockRes = mockDeep<Response>()
    mockRes.status = statusMock as any
    mockRes.json = jsonMock as any
  })

  describe('getDashboardStats', () => {
    it('should return dashboard stats successfully', async () => {
      const admin = createAdmin({ id: 'admin-123' })
      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      ;(prisma.user.count as jest.Mock).mockResolvedValueOnce(100) // total users
      ;(prisma.user.count as jest.Mock).mockResolvedValueOnce(50) // active users
      ;(prisma.user.count as jest.Mock).mockResolvedValueOnce(5) // new users today
      ;(prisma.testResult.count as jest.Mock).mockResolvedValueOnce(25) // test submissions

      await getDashboardStats(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'success',
        data: {
          total_users: 100,
          active_users_24h: 50,
          new_users_today: 5,
          test_submissions_24h: 25,
          total_revenue: null,
          revenue_today: null,
          revenue_tracking_enabled: false,
        },
      })
    })

    it('should return 500 on database error', async () => {
      mockReq.user = { userId: 'admin-123', email: 'admin@test.com', role: 'ADMIN' }
      ;(prisma.user.count as jest.Mock).mockRejectedValue(new Error('Database error'))

      await getDashboardStats(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      })
    })
  })

  describe('getUsers', () => {
    it('should return paginated users', async () => {
      const admin = createAdmin({ id: 'admin-123' })
      const users = [
        createUser({ id: 'user-1', email: 'user1@test.com' }),
        createUser({ id: 'user-2', email: 'user2@test.com' }),
      ]

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.query = { page: '1', limit: '20' }
      ;(prisma.user.findMany as jest.Mock).mockResolvedValue(users)
      ;(prisma.user.count as jest.Mock).mockResolvedValue(2)

      await getUsers(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'success',
        data: {
          users: expect.any(Array),
          pagination: {
            page: 1,
            limit: 20,
            total: 2,
            totalPages: 1,
          },
        },
      })
    })

    it('should filter users by search query', async () => {
      const admin = createAdmin({ id: 'admin-123' })
      const users = [createUser({ id: 'user-1', email: 'search@test.com' })]

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.query = { search: 'search' }
      ;(prisma.user.findMany as jest.Mock).mockResolvedValue(users)
      ;(prisma.user.count as jest.Mock).mockResolvedValue(1)

      await getUsers(mockReq as any, mockRes as any, jest.fn())

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.any(Array),
          }),
        })
      )
    })
  })

  describe('updateUserRole', () => {
    it('should update user role successfully', async () => {
      const admin = createAdmin({ id: 'admin-123' })
      const user = createUser({ id: 'user-456', role: 'STUDENT' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: user.id }
      mockReq.body = { role: 'INSTRUCTOR' }
      ;(prisma.user.update as jest.Mock).mockResolvedValue({
        ...user,
        role: 'INSTRUCTOR',
      })

      await updateUserRole(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'success',
        message: 'User role updated successfully',
        data: expect.objectContaining({ role: 'INSTRUCTOR' }),
      })
    })

    it('should return 400 for invalid role', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: 'user-456' }
      mockReq.body = { role: 'invalid_role' }

      await updateUserRole(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(400)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'Invalid role',
        code: 'VALIDATION_ERROR',
      })
    })

    it('should return 500 on database error', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: 'user-456' }
      mockReq.body = { role: 'INSTRUCTOR' }
      ;(prisma.user.update as jest.Mock).mockRejectedValue(new Error('Database error'))

      await updateUserRole(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      })
    })
  })

  describe('deleteUser', () => {
    it('should delete user successfully, preserve auditLog, and revoke auth caches', async () => {
      const admin = createAdmin({ id: 'admin-123' })
      const user = createUser({ id: 'user-456', role: 'STUDENT' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: user.id }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        role: user.role,
        deletedAt: null,
      })
      ;(prisma.user.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
      ;(prisma.userSession.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
      ;(prisma.$transaction as jest.Mock).mockImplementationOnce(async fn =>
        typeof fn === 'function' ? fn(prisma) : []
      )

      await deleteUser(mockReq as any, mockRes as any, jest.fn())

      const { invalidateUserAccountStatus } = jest.requireMock(
        '../../src/middleware/authMiddleware'
      ) as { invalidateUserAccountStatus: jest.Mock }
      const { cacheService } = jest.requireMock('../../src/services/CacheService') as {
        cacheService: { set: jest.Mock; delete: jest.Mock }
      }
      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'success',
        message: 'User deleted successfully',
        data: null,
      })
      expect(prisma.auditLog.deleteMany).not.toHaveBeenCalled()
      expect(prisma.firebaseIdentity.deleteMany).toHaveBeenCalledWith({ where: { userId: user.id } })
      expect(prisma.aIChatSession.deleteMany).toHaveBeenCalledWith({ where: { userId: user.id } })
      expect(invalidateUserAccountStatus).toHaveBeenCalledWith(user.id)
      expect(cacheService.set).toHaveBeenCalledWith(
        `bl:user:${user.id}`,
        expect.any(Number),
        getUserBlacklistTtlSeconds(86_400)
      )
    })

    it('should prevent self-deletion', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: admin.id } // Trying to delete self

      await deleteUser(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(400)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'Cannot delete your own account',
        code: 'VALIDATION_ERROR',
      })
    })

    it('should return 404 when target user not found', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: 'user-456' }
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.$transaction as jest.Mock).mockImplementationOnce(async fn =>
        typeof fn === 'function' ? fn(prisma) : []
      )

      await deleteUser(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(404)
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'error',
          message: 'User not found',
        })
      )
    })

    it('should return 500 on database error', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      mockReq.params = { id: 'user-456' }
      // findUnique succeeds (user exists), but $transaction fails
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue({
        role: 'STUDENT',
        username: 'testuser',
      })
      ;(prisma.$transaction as jest.Mock).mockRejectedValue(new Error('Database error'))

      await deleteUser(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'Internal server error',
        code: 'INTERNAL_ERROR',
      })
    })
  })

  describe('getSystemStatus', () => {
    it('should return system status when database is connected', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([{ 1: 1 }])

      await getSystemStatus(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(200)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'success',
        data: {
          database: 'connected',
          timestamp: expect.any(String),
          uptime: expect.any(Number),
        },
      })
    })

    it('should return 500 when database is disconnected', async () => {
      const admin = createAdmin({ id: 'admin-123' })

      mockReq.user = { userId: admin.id, email: admin.email, role: admin.role }
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('Connection failed'))

      await getSystemStatus(mockReq as any, mockRes as any, jest.fn())

      expect(statusMock).toHaveBeenCalledWith(500)
      expect(jsonMock).toHaveBeenCalledWith({
        status: 'error',
        message: 'System check failed',
        code: 'INTERNAL_ERROR',
      })
    })
  })
})
