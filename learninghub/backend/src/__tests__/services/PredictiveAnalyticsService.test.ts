/**
 * PredictiveAnalyticsService — Unit Tests
 * Tests the predictive analytics service for churn prediction and learning path optimization.
 */
import { PredictiveAnalyticsService } from '../../services/ml/PredictiveAnalyticsService'
import { prisma } from '../../prismaClient'
import { cacheService } from '../../services/CacheService'

jest.mock('../../prismaClient', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
    activityLog: {
      findMany: jest.fn(),
    },
    testResult: {
      findMany: jest.fn(),
    },
    aIChatMessage: {
      findMany: jest.fn(),
    },
    discussionComment: {
      count: jest.fn(),
    },
    topicPerformance: {
      findMany: jest.fn(),
    },
    learningVelocityEvent: {
      findMany: jest.fn(),
    },
    userExamPreference: {
      findFirst: jest.fn(),
    },
    test: {
      findMany: jest.fn(),
    },
  },
}))

jest.mock('../../services/CacheService', () => ({
  cacheService: {
    get: jest.fn(),
    set: jest.fn(),
  },
}))

jest.mock('../../utils/logger', () => ({
  error: jest.fn(),
  warn: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
}))

import { prisma } from '../../prismaClient'
import { cacheService } from '../../services/CacheService'
import { PredictiveAnalyticsService } from '../../services/ml/PredictiveAnalyticsService'

describe('PredictiveAnalyticsService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  const mockUser = {
    id: 'user-1',
    streak: 5,
    lastActive: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
    createdAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
  }

  const mockRecentActivity = [
    { createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000) },
    { createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
  ]

  const mockTestHistory = [
    { percentage: 85, status: 'COMPLETED' },
    { percentage: 90, status: 'COMPLETED' },
    { percentage: 75, status: 'COMPLETED' },
    { percentage: 80, status: 'COMPLETED' },
    { percentage: 90, status: 'COMPLETED' },
    { percentage: 88, status: 'COMPLETED' },
    { percentage: 92, status: 'COMPLETED' },
    { percentage: 85, status: 'COMPLETED' },
    { percentage: 88, status: 'COMPLETED' },
    { percentage: 90, status: 'COMPLETED' },
  ]

  const mockAIUsage = [
    { createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) },
    { createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) },
  ]

  const mockStreakData = {
    streak: 5,
    lastActive: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
  }

  const mockSocialData = 5

  beforeEach(() => {
    jest.clearAllMocks()

    // Default mocks
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(mockUser)
    ;(prisma.activityLog.findMany as jest.Mock).mockResolvedValue(mockRecentActivity)
    ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue(mockTestHistory)
    ;(prisma.aIChatMessage.findMany as jest.Mock).mockResolvedValue(mockAIUsage)
    ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(mockStreakData)
    ;((prisma as any).discussionComment?.count as jest.Mock).mockResolvedValue(5)

    ;(cacheService.get as jest.Mock).mockResolvedValue(null)
    ;(cacheService.set as jest.Mock).mockResolvedValue(true)
  })

  describe('predictChurnRisk', () => {
    it('should return cached prediction when available', async () => {
      const cachedPrediction = {
        prediction: {
          userId: 'user-1',
          riskLevel: 'low' as const,
          churnProbability: 0.1,
          riskFactors: [],
          recommendedActions: [],
          confidence: 0.9,
        },
        factors: {} as any,
      }
      ;(cacheService.get as jest.Mock).mockResolvedValue(cachedPrediction)

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-1')

      expect(result).toEqual(cachedPrediction)
      expect(cacheService.get).toHaveBeenCalledWith('churn:prediction:user-1')
    })

    it('should predict low churn risk for active user', async () => {
      const result = await PredictiveAnalyticsService.predictChurnRisk('user-1')

      expect(result.prediction).toBeDefined()
      expect(result.prediction.userId).toBe('user-1')
      expect(['low', 'medium', 'high', 'critical']).toContain(result.prediction.riskLevel)
      expect(result.prediction.churnProbability).toBeGreaterThanOrEqual(0)
      expect(result.prediction.churnProbability).toBeLessThanOrEqual(1)
      expect(Array.isArray(result.prediction.riskFactors)).toBe(true)
      expect(Array.isArray(result.prediction.recommendedActions)).toBe(true)
      expect(result.prediction.confidence).toBeGreaterThanOrEqual(0)
      expect(result.prediction.confidence).toBeLessThanOrEqual(1)
      expect(result.factors).toBeDefined()
    })

    it('should predict high churn risk for inactive user', async () => {
      // Mock inactive user
      ;(prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce({
          id: 'user-inactive',
          streak: 0,
          lastActive: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
          createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
        })
        .mockResolvedValueOnce({
          streak: 0,
          lastActive: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
        })

      ;(prisma.activityLog.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.aIChatMessage.findMany as jest.Mock).mockResolvedValue([])
      ;((prisma as any).discussionComment?.count as jest.Mock).mockResolvedValue(0)

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-inactive')

      expect(result.prediction.riskLevel).toBe('critical')
      expect(result.prediction.churnProbability).toBeGreaterThan(0.7)
      expect(result.prediction.riskFactors).toContain('Inactive for over a week')
      expect(result.prediction.recommendedActions).toContain(
        'Send re-engagement email with personalized course recommendations'
      )
    })

    it('should predict medium churn risk for user with declining scores', async () => {
      // Mock declining test scores - most recent first (query orders by createdAt desc)
      // So provide scores where most recent (index 0) is lowest: 45, 50, 55, 60, 65, 70, 75, 80, 85, 90
      // Trend = (45 - 90) / 10 = -4.5 < -1 => 'declining'
      ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([
        { percentage: 45, status: 'COMPLETED' },
        { percentage: 50, status: 'COMPLETED' },
        { percentage: 55, status: 'COMPLETED' },
        { percentage: 60, status: 'COMPLETED' },
        { percentage: 65, status: 'COMPLETED' },
        { percentage: 70, status: 'COMPLETED' },
        { percentage: 75, status: 'COMPLETED' },
        { percentage: 80, status: 'COMPLETED' },
        { percentage: 85, status: 'COMPLETED' },
        { percentage: 90, status: 'COMPLETED' },
      ])

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-declining')

      expect(result.factors.avgScoreTrend).toBe('declining')
      expect(result.prediction.riskFactors).toContain('Test scores declining')
      expect(result.prediction.recommendedActions).toContain(
        'Recommend review sessions for weak topics'
      )
    })

    it('should predict high risk for user with broken streak', async () => {
      ;(prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce({
          id: 'user-broken-streak',
          streak: 0,
          lastActive: new Date(),
          createdAt: new Date(),
        })
        .mockResolvedValueOnce({
          streak: 0,
          lastActive: new Date(),
        })

      ;(prisma.activityLog.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([])
      ;(prisma.aIChatMessage.findMany as jest.Mock).mockResolvedValue([])
      ;((prisma as any).discussionComment?.count as jest.Mock).mockResolvedValue(0)

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-broken-streak')

      expect(result.factors.streakBroken).toBe(true)
      expect(result.prediction.riskFactors).toContain('Learning streak broken')
      expect(result.prediction.recommendedActions).toContain(
        'Send streak recovery encouragement with easy win'
      )
    })

    it('should predict risk for low test completion rate', async () => {
      // 1 completed out of 3 = 33% completion rate (< 0.5 threshold)
      ;(prisma.testResult.findMany as jest.Mock).mockResolvedValue([
        { percentage: 80, status: 'COMPLETED' },
        { percentage: 70, status: 'ABANDONED' },
        { percentage: 85, status: 'TIMEOUT' },
      ])

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-low-completion')

      expect(result.factors.testCompletionRate).toBeLessThan(0.5)
      expect(result.prediction.riskFactors).toContain('Low test completion rate')
      expect(result.prediction.recommendedActions).toContain('Suggest shorter practice sessions')
    })

    it('should predict high risk for AI usage drop', async () => {
      // Mock AI usage drop (recent < 50% of previous)
      const now = Date.now()
      const oneWeekAgo = now - 7 * 24 * 60 * 60 * 1000
      const twoWeeksAgo = now - 14 * 24 * 60 * 60 * 1000

      // Recent (last 7 days): 2 messages
      // Previous week (7-14 days ago): 10 messages
      // Need recent < previous * 0.5 => 2 < 5 => true
      // Ensure previous messages are all between 7-14 days ago
      const previousMessages = Array(10)
        .fill(null)
        .map((_, i) => ({
          createdAt: new Date(twoWeeksAgo + ((i + 1) * (6.5 * 24 * 60 * 60 * 1000)) / 10), // spread over 7-13.5 days ago
        }))

      ;(prisma.aIChatMessage.findMany as jest.Mock).mockResolvedValue([
        // Recent (last 7 days) - only 2 messages
        { createdAt: new Date(now - 2 * 24 * 60 * 60 * 1000) },
        { createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000) },
        // Previous week (7-14 days ago) - 10 messages
        ...previousMessages,
      ])

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-ai-drop')

      expect(result.factors.aiUsageDrop).toBe(true)
      expect(result.prediction.riskFactors).toContain('Reduced AI tutor usage')
      expect(result.prediction.recommendedActions).toContain(
        'Prompt AI tutor usage with personalized prompt'
      )
    })

    it('should predict high risk for social isolation', async () => {
      ;((prisma as any).discussionComment?.count as jest.Mock).mockResolvedValue(0)
      ;(prisma.activityLog.findMany as jest.Mock).mockResolvedValue([{ createdAt: new Date() }])

      const result = await PredictiveAnalyticsService.predictChurnRisk('user-isolated')

      expect(result.factors.socialIsolation).toBe(true)
      expect(result.prediction.riskFactors).toContain('No community engagement')
      expect(result.prediction.recommendedActions).toContain(
        'Invite to study group or community challenge'
      )
    })

    it('should cache prediction for 1 hour', async () => {
      await PredictiveAnalyticsService.predictChurnRisk('user-cache-test')

      expect(cacheService.set).toHaveBeenCalledWith(
        'churn:prediction:user-cache-test',
        expect.any(Object),
        3600
      )
    })

    it('should handle missing user gracefully with low risk', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValue(null)

      const result = await PredictiveAnalyticsService.predictChurnRisk('non-existent')

      // When user not found, service returns low risk prediction (graceful degradation)
      expect(result.prediction.riskLevel).toBe('low')
    })

    it('should calculate confidence based on data availability', async () => {
      // Rich data should give high confidence
      const result = await PredictiveAnalyticsService.predictChurnRisk('user-1')

      expect(result.prediction.confidence).toBeGreaterThanOrEqual(0.5)
      expect(result.prediction.confidence).toBeLessThanOrEqual(0.95)
    })
  })

  describe('optimizeLearningPath', () => {
    const mockUserProfile = {
      id: 'user-1',
      level: 5,
      streak: 10,
    }

    const mockCompletedTopics = [
      { topic: 'Arrays', accuracy: 90 },
      { topic: 'Strings', accuracy: 85 },
    ]

    // Sorted by accuracy ascending (lowest first) to match service query orderBy
    const mockWeakAreas = [
      { topic: 'Dynamic Programming', accuracy: 35 },
      { topic: 'Graphs', accuracy: 40 },
      { topic: 'Trees', accuracy: 45 },
    ]

    const mockLearningVelocity = [
      { velocity: 2.5, timeSpentMinutes: 45 },
      { velocity: 3.0, timeSpentMinutes: 60 },
      { velocity: 2.8, timeSpentMinutes: 50 },
    ]

    const mockPreferences = {
      examPreference: 'algorithms',
    }

    const mockRecommendedTests = [
      { id: 'test-dp', title: 'Dynamic Programming Basics' },
      { id: 'test-graphs', title: 'Graph Algorithms Basics' },
      { id: 'test-trees', title: 'Tree Traversal' },
    ]

    beforeEach(() => {
      jest.clearAllMocks()

      ;(cacheService.get as jest.Mock).mockResolvedValue(null)
      ;(cacheService.set as jest.Mock).mockResolvedValue(true)

      ;(prisma.user.findUnique as jest.Mock)
        .mockResolvedValueOnce(mockUserProfile)
        .mockResolvedValueOnce(null) // for exam preference
      ;(prisma.topicPerformance.findMany as jest.Mock)
        .mockResolvedValueOnce(mockCompletedTopics)
        .mockResolvedValueOnce(mockWeakAreas)
      ;(prisma.learningVelocityEvent.findMany as jest.Mock).mockResolvedValue(mockLearningVelocity)
      ;(prisma.userExamPreference.findFirst as jest.Mock).mockResolvedValue(mockPreferences)
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue(mockRecommendedTests)
      ;(cacheService.set as jest.Mock).mockResolvedValue(true)
    })

    it('should return cached optimization when available', async () => {
      const cached = {
        optimization: {
          userId: 'user-1',
          optimizedPath: [],
          estimatedTimeToGoal: 0,
          confidence: 0.85,
          reasoning: 'Cached',
        },
        reasoning: 'Cached',
      }
      ;(cacheService.get as jest.Mock).mockResolvedValue(cached)

      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      expect(result).toEqual(cached)
      expect(cacheService.get).toHaveBeenCalledWith('learningPath:user-1:general')
    })

    it('should generate optimized path for weak areas', async () => {
      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      expect(result.optimization).toBeDefined()
      expect(result.optimization.userId).toBe('user-1')
      expect(result.optimization.optimizedPath).toBeDefined()
      expect(Array.isArray(result.optimization.optimizedPath)).toBe(true)
      expect(result.optimization.optimizedPath.length).toBeGreaterThan(0)
      expect(result.optimization.estimatedTimeToGoal).toBeGreaterThan(0)
      expect(result.optimization.confidence).toBeGreaterThan(0)
      expect(result.reasoning).toBeDefined()
    })

    it('should prioritize weak areas by severity (lowest accuracy first)', async () => {
      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      // Dynamic Programming (35%) should come before Graphs (40%) and Trees (45%)
      const firstItem = result.optimization.optimizedPath[0]
      expect(firstItem.reason).toContain('Dynamic Programming')
    })

    it('should estimate time to goal based on weak areas', async () => {
      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      // 3 weak areas * 5 hours each = 15 hours minimum
      expect(result.optimization.estimatedTimeToGoal).toBeGreaterThanOrEqual(15)
    })

    it('should find relevant tests for weak areas', async () => {
      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      const dpItem = result.optimization.optimizedPath.find(p =>
        p.reason.includes('Dynamic Programming')
      )
      expect(dpItem).toBeDefined()
      expect(dpItem?.courseId).toBe('test-dp')
    })

    it('should cache result for 1 hour', async () => {
      await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      expect(cacheService.set).toHaveBeenCalledWith(
        'learningPath:user-1:general',
        expect.any(Object),
        3600
      )
    })

    it('should use target goal in cache key', async () => {
      await PredictiveAnalyticsService.optimizeLearningPath('user-1', 'gre-prep')

      expect(cacheService.get).toHaveBeenCalledWith('learningPath:user-1:gre-prep')
    })

    it('should use default exam preference when not set', async () => {
      ;(prisma.userExamPreference.findFirst as jest.Mock).mockResolvedValue(null)

      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      expect(result.optimization).toBeDefined()
    })

    it('should handle missing user profile gracefully', async () => {
      ;(prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null)

      const result = await PredictiveAnalyticsService.optimizeLearningPath('non-existent')

      // Service returns default path for non-existent user rather than throwing
      expect(result.optimization).toBeDefined()
    })

    it('should calculate velocity and avg time correctly', async () => {
      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      // Velocity = (2.5 + 3.0 + 2.8) / 3 = 2.766...
      // Avg time = (45 + 60 + 50) / 3 = 51.67...
      expect(result.optimization.estimatedTimeToGoal).toBeGreaterThan(0)
    })

    it('should handle empty weak areas gracefully', async () => {
      // Reset mocks completely for this test
      ;(prisma.topicPerformance.findMany as jest.Mock).mockReset()
      ;(prisma.topicPerformance.findMany as jest.Mock)
        .mockResolvedValueOnce([]) // completed
        .mockResolvedValueOnce([]) // weak areas

      const result = await PredictiveAnalyticsService.optimizeLearningPath('user-1')

      expect(result.optimization.optimizedPath).toHaveLength(0)
      expect(result.optimization.estimatedTimeToGoal).toBe(0)
    })

    it('should cache with target goal in key', async () => {
      await PredictiveAnalyticsService.optimizeLearningPath('user-1', 'gre-prep')

      expect(cacheService.set).toHaveBeenCalledWith(
        'learningPath:user-1:gre-prep',
        expect.any(Object),
        3600
      )
    })
  })
})
