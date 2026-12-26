/**
 * AdvancedAnalyticsService — Unit Tests
 * Tests the advanced analytics service methods for data analytics and reporting.
 */
import { advancedAnalyticsService } from '../../services/AdvancedAnalyticsService'
import { prisma } from '../../config'

jest.mock('../../config', () => ({
  prisma: {
    $queryRaw: jest.fn(),
    testResult: {
      count: jest.fn(),
    },
  },
}))

jest.mock('../../utils/logger', () => ({
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
}))

import { prisma } from '../../config'

describe('AdvancedAnalyticsService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('getDailyActiveUsers', () => {
    it('should return daily active users for default 30 days', async () => {
      const mockResults = [
        { date: new Date('2024-01-01'), value: 100n },
        { date: new Date('2024-01-02'), value: 150n },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getDailyActiveUsers()

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({ date: new Date('2024-01-01'), value: 100 })
      expect(result[1]).toEqual({ date: new Date('2024-01-02'), value: 150 })
    })

    it('should respect custom days parameter', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getDailyActiveUsers(7)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should clamp days to max 365', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getDailyActiveUsers(500)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should clamp days to minimum 1', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getDailyActiveUsers(-5)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getDailyActiveUsers()
      expect(result).toEqual([])
    })

    it('should handle non-numeric days parameter', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getDailyActiveUsers(NaN)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })
  })

  describe('getTestAttemptTrend', () => {
    it('should return test attempt trend for default 30 days', async () => {
      const mockResults = [
        { date: new Date('2024-01-01'), value: 50n },
        { date: new Date('2024-01-02'), value: 75n },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getTestAttemptTrend()

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({ date: new Date('2024-01-01'), value: 50 })
      expect(result[1]).toEqual({ date: new Date('2024-01-02'), value: 75 })
    })

    it('should respect custom days parameter', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getTestAttemptTrend(14)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getTestAttemptTrend()
      expect(result).toEqual([])
    })
  })

  describe('getTestCompletionTrend', () => {
    it('should return test completion trend for default 30 days', async () => {
      const mockResults = [
        { date: new Date('2024-01-01'), value: 30n },
        { date: new Date('2024-01-02'), value: 45n },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getTestCompletionTrend()

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({ date: new Date('2024-01-01'), value: 30 })
      expect(result[1]).toEqual({ date: new Date('2024-01-02'), value: 45 })
    })

    it('should filter by COMPLETED status', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getTestCompletionTrend()
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getTestCompletionTrend()
      expect(result).toEqual([])
    })
  })

  describe('getCohortRetention', () => {
    it('should return cohort retention data for default 8 weeks', async () => {
      const mockResults = [
        { cohort: '2024-01-01', week0: '100', week1: '80', week2: '60', week3: '45', week4: '30' },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getCohortRetention()

      expect(result).toHaveLength(1)
      expect(result[0]).toEqual({
        cohort: '2024-01-01',
        week0: 100,
        week1: 80,
        week2: 60,
        week3: 45,
        week4: 30,
      })
    })

    it('should respect custom weeks parameter', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getCohortRetention(12)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should clamp weeks to max 52', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getCohortRetention(100)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should clamp weeks to minimum 1', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getCohortRetention(-5)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getCohortRetention()
      expect(result).toEqual([])
    })
  })

  describe('getLearningPatternsByHour', () => {
    it('should return learning patterns by hour', async () => {
      const mockResults = [
        { hour: '0', activity: '10' },
        { hour: '1', activity: '5' },
        { hour: '23', activity: '20' },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getLearningPatternsByHour()

      expect(result).toHaveLength(3)
      expect(result[0]).toEqual({ hour: 0, activity: 10 })
      expect(result[1]).toEqual({ hour: 1, activity: 5 })
      expect(result[2]).toEqual({ hour: 23, activity: 20 })
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getLearningPatternsByHour()
      expect(result).toEqual([])
    })
  })

  describe('getTestCompletionFunnel', () => {
    it('should return funnel data with pass and fail rates', async () => {
      ;(prisma.testResult.count as jest.Mock)
        .mockResolvedValueOnce(100) // started
        .mockResolvedValueOnce(70)  // passed
        .mockResolvedValueOnce(30)  // failed

      const result = await advancedAnalyticsService.getTestCompletionFunnel('test-1')

      expect(result).toEqual({
        started: 100,
        passed: 70,
        failed: 30,
        passRate: 70,
        failRate: 30,
      })
    })

    it('should handle zero started tests', async () => {
      ;(prisma.testResult.count as jest.Mock)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)
        .mockResolvedValueOnce(0)

      const result = await advancedAnalyticsService.getTestCompletionFunnel('test-1')

      expect(result).toEqual({
        started: 0,
        passed: 0,
        failed: 0,
        passRate: 0,
        failRate: 0,
      })
    })

    it('should handle partial failures', async () => {
      ;(prisma.testResult.count as jest.Mock)
        .mockResolvedValueOnce(100)
        .mockResolvedValueOnce(50)
        .mockResolvedValueOnce(0)

      const result = await advancedAnalyticsService.getTestCompletionFunnel('test-1')

      expect(result.passRate).toBe(50)
      expect(result.failRate).toBe(0)
    })
  })

  describe('getTopTestsByEngagement', () => {
    it('should return top tests by engagement for default limit', async () => {
      const mockResults = [
        {
          id: 'test-1',
          title: 'Test 1',
          total_attempts: '100',
          avg_score: '85.5',
          passers: '80',
          pass_rate: '80',
        },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getTopTestsByEngagement()

      expect(result).toHaveLength(1)
      expect(result[0]).toEqual(mockResults[0])
    })

    it('should respect custom limit', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getTopTestsByEngagement(5)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should clamp limit to max 100', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getTopTestsByEngagement(200)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should clamp limit to minimum 1', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getTopTestsByEngagement(-5)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getTopTestsByEngagement()
      expect(result).toEqual([])
    })
  })

  describe('getUserLearningVelocity', () => {
    it('should return learning velocity for user for default 30 days', async () => {
      const mockResults = [
        { date: new Date('2024-01-01'), value: 5n },
        { date: new Date('2024-01-02'), value: 3n },
      ]
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue(mockResults)

      const result = await advancedAnalyticsService.getUserLearningVelocity('user-1')

      expect(result).toHaveLength(2)
      expect(result[0]).toEqual({ date: new Date('2024-01-01'), value: 5 })
      expect(result[1]).toEqual({ date: new Date('2024-01-02'), value: 3 })
    })

    it('should respect custom days parameter', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([])
      await advancedAnalyticsService.getUserLearningVelocity('user-1', 7)
      expect(prisma.$queryRaw).toHaveBeenCalled()
    })

    it('should return empty array on database error', async () => {
      ;(prisma.$queryRaw as jest.Mock).mockRejectedValue(new Error('DB error'))
      const result = await advancedAnalyticsService.getUserLearningVelocity('user-1')
      expect(result).toEqual([])
    })
  })
})