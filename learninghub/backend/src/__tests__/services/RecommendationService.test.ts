import { RecommendationService } from '../../services/RecommendationService'
import { prisma } from '../../prismaClient'
import { topicPerformanceService } from '../../services/TopicPerformanceService'
import { conductorClient } from '../../services/ml/ConductorClient'

jest.mock('../../prismaClient', () => ({
  prisma: {
    userExamPreference: {
      findUnique: jest.fn(),
    },
    topicPerformance: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
  },
}))

jest.mock('../../services/TopicPerformanceService', () => ({
  topicPerformanceService: {
    getWeakTopics: jest.fn(),
    getTopicsDueForReview: jest.fn(),
  },
}))

jest.mock('../../services/ml/ConductorClient', () => ({
  conductorClient: {
    getDktRecommendations: jest.fn(),
  },
}))

jest.mock('../../services/CacheService', () => ({
  cacheService: {
    getOrSet: jest.fn((key, cb) => cb()),
    recommendationStudyKey: jest.fn().mockReturnValue('mock-key'),
    recommendationTestKey: jest.fn().mockReturnValue('mock-test-key'),
    recommendationRoadmapKey: jest.fn().mockReturnValue('mock-roadmap-key'),
    recommendationSpacedKey: jest.fn().mockReturnValue('mock-spaced-key'),
  },
}))

describe('RecommendationService', () => {
  let recommendationService: RecommendationService
  const mockDate = new Date('2023-10-15T12:00:00Z')

  beforeEach(() => {
    recommendationService = new RecommendationService()
    jest.clearAllMocks()
    jest.useFakeTimers()
    jest.setSystemTime(mockDate)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('getStudyRecommendations', () => {
    it('should generate recommendations combining weak topics and review topics', async () => {
      // Arrange
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([
        {
          topicName: 'Math',
          accuracy: 40,
          lastAttemptAt: new Date(Date.now() - 5 * 86400000),
          totalAttempts: 3,
        },
      ])

      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([
        {
          topicName: 'Science',
          accuracy: 85,
          lastAttemptAt: new Date(Date.now() - 10 * 86400000),
          totalAttempts: 5,
        },
      ])

      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null) // No exam prefs

      // Act
      const recs = await recommendationService.getStudyRecommendations('user-1')

      // Assert
      expect(recs.length).toBe(2)
      expect(recs[0].topicName).toBe('Math') // weak topics come first
      expect(recs[0].type).toBe('weak_area')
      expect(recs[1].topicName).toBe('Science')
      expect(recs[1].type).toBe('review_due')
    })
  })

  describe('getSpacedRepetitionRecommendations', () => {
    it('should combine Conductor ML predictions with forgetting-curve fallback for remaining overdue topics', async () => {
      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue([
        { topic_name: 'Dynamic Programming', priority: 92, expected_accuracy: 44 },
      ])
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([
        {
          topicName: 'Dynamic Programming',
          subjectName: 'DSA',
          accuracy: 60,
          totalAttempts: 4,
          lastAttemptAt: new Date(Date.now() - 2 * 86400000),
        },
        {
          topicName: 'Trees',
          subjectName: 'DSA',
          accuracy: 50,
          totalAttempts: 1,
          lastAttemptAt: new Date(Date.now() - 10 * 86400000),
        },
      ])

      const recs = await recommendationService.getSpacedRepetitionRecommendations('user-1', 5)

      expect(recs).toHaveLength(2)
      expect(recs[0].topicName).toBe('Dynamic Programming')
      expect(recs[0].priority).toBe(92)
      expect(recs[0].reason).toContain('ML predicts knowledge decay')
      expect(recs[1].topicName).toBe('Trees')
      expect(recs[1].reason).toContain('est. retention:')
    })

    it('should gracefully fall back to forgetting-curve scheduling if Conductor ML errors', async () => {
      ;(conductorClient.getDktRecommendations as jest.Mock).mockRejectedValue(
        new Error('Conductor timeout')
      )
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([
        {
          topicName: 'Graphs',
          subjectName: 'DSA',
          accuracy: 40,
          totalAttempts: 2,
          lastAttemptAt: new Date(Date.now() - 14 * 86400000),
        },
      ])

      const recs = await recommendationService.getSpacedRepetitionRecommendations('user-1', 5)

      expect(recs).toHaveLength(1)
      expect(recs[0].topicName).toBe('Graphs')
      expect(recs[0].type).toBe('review_due')
      expect(recs[0].priority).toBeGreaterThan(0)
    })
  })
})
