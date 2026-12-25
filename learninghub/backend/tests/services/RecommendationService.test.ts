import { RecommendationService } from '../../src/services/RecommendationService'
import { prisma } from '../../src/prismaClient'
import { topicPerformanceService } from '../../src/services/TopicPerformanceService'
import { conductorClient } from '../../src/services/ml/ConductorClient'

jest.mock('../../src/prismaClient', () => {
  const mockClient = {
    $queryRaw: jest.fn(),
    userExamPreference: {
      findUnique: jest.fn(),
    },
    topicPerformance: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    test: {
      findMany: jest.fn(),
    },
  }
  return { prisma: mockClient }
})

jest.mock('../../src/services/TopicPerformanceService', () => ({
  topicPerformanceService: {
    getWeakTopics: jest.fn(),
    getTopicsDueForReview: jest.fn(),
    getTopicMasteryMap: jest.fn(),
  },
}))

jest.mock('../../src/services/ml/ConductorClient', () => ({
  conductorClient: {
    getDktRecommendations: jest.fn(),
  },
}))

jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    getOrSet: jest.fn((key, fetcher) => fetcher()),
    recommendationStudyKey: jest.fn((id: string) => `study_${id}`),
    recommendationTestKey: jest.fn((id: string) => `test_${id}`),
    recommendationRoadmapKey: jest.fn((id: string) => `roadmap_${id}`),
    recommendationSpacedKey: jest.fn((id: string) => `spaced_${id}`),
  },
}))

describe('RecommendationService Suite', () => {
  let service: RecommendationService

  beforeEach(() => {
    jest.clearAllMocks()
    service = new RecommendationService()
  })

  describe('getStudyRecommendations', () => {
    it('should return prioritized study recommendations (weak areas first)', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([
        {
          topicName: 'Algebra',
          subjectName: 'Math',
          accuracy: 40,
          totalAttempts: 5,
          lastAttemptAt: new Date(Date.now() - 86400000 * 3),
        },
      ])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([
        {
          topicName: 'Geometry',
          subjectName: 'Math',
          accuracy: 70,
          totalAttempts: 10,
          lastAttemptAt: new Date(Date.now() - 86400000 * 15),
        },
      ])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)

      const recs = await service.getStudyRecommendations('user-1', 10)

      expect(recs.length).toBe(2)
      expect(recs[0].topicName).toBe('Algebra') // Weak area has higher priority
      expect(recs[0].type).toBe('weak_area')
      expect(recs[1].topicName).toBe('Geometry')
      expect(recs[1].type).toBe('review_due')
    })

    it('should deduplicate topics that appear in both weak and dueForReview lists', async () => {
      const sameDate = new Date()
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([
        { topicName: 'Algebra', accuracy: 30, totalAttempts: 5, lastAttemptAt: sameDate },
      ])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([
        { topicName: 'Algebra', accuracy: 30, totalAttempts: 5, lastAttemptAt: sameDate },
      ])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)

      const recs = await service.getStudyRecommendations('user-1', 10)

      expect(recs.length).toBe(1)
      expect(recs[0].topicName).toBe('Algebra')
      expect(recs[0].type).toBe('weak_area')
    })

    it('batches candidate topic lookups and skips legacy topicName-keyed rows', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue({
        subjectIds: [],
        exam: {
          subjects: [
            {
              id: 'sub-1',
              name: 'Physics',
              topics: [
                { id: 'uuid-kinematics', name: 'Kinematics' },
                { id: 'uuid-optics', name: 'Optics' },
              ],
            },
          ],
        },
      })
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([
        { topicId: 'Kinematics', topicName: 'Kinematics' },
      ])

      const recs = await service.getStudyRecommendations('user-1', 10)

      expect(prisma.topicPerformance.findMany).toHaveBeenCalledTimes(1)
      expect(prisma.topicPerformance.findUnique).not.toHaveBeenCalled()
      expect(recs.map(r => r.topicName)).toEqual(['Optics'])
    })
  })

  describe('getNextTestRecommendation', () => {
    it('uses the scoped ranking and reports question coverage with the evidence', async () => {
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue({ examId: 'exam-1' })
      ;(prisma.$queryRaw as jest.Mock).mockResolvedValue([
        {
          testId: 't-1',
          testTitle: 'Algebra Mastery Test',
          questionCount: 10,
          matchingQuestionCount: 10,
          evidence: { topic: 'Algebra', correct: 2, attempts: 5 },
        },
        {
          testId: 't-2',
          testTitle: 'General Math Test',
          questionCount: 5,
          matchingQuestionCount: 0,
          evidence: null,
        },
      ])
      const recs = await service.getNextTestRecommendation('user-1', 5)
      expect(recs.map(r => [r.testId, r.matchScore])).toEqual([
        ['t-1', 100],
        ['t-2', 0],
      ])
      expect(recs[0].reason).toContain('2 of 5')
      expect((prisma.$queryRaw as jest.Mock).mock.calls[0][1].values).toContain('exam-1')
      await service.getNextTestRecommendation('user-1', 3, 'exam-2')
      expect((prisma.$queryRaw as jest.Mock).mock.calls[1][1].values).toContain('exam-2')
      expect(prisma.userExamPreference.findUnique).toHaveBeenCalledTimes(1)
    })
  })

  describe('getImprovementRoadmap', () => {
    it('should generate a weekly plan to reach target mastery', async () => {
      ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue({
        overallAccuracy: 50,
        weakTopics: [{ topicName: 'Algebra', accuracy: 40, totalAttempts: 5 }],
        topics: [
          { topicName: 'Algebra', accuracy: 40, strengthLevel: 'weak', totalAttempts: 5 },
          { topicName: 'Geometry', accuracy: 55, strengthLevel: 'developing', totalAttempts: 4 },
        ],
      })

      const roadmap = await service.getImprovementRoadmap('user-1', 2)

      expect(roadmap.currentLevel).toBe('Developing') // 50% = Developing
      expect(roadmap.targetLevel).toBe('Intermediate') // Next level after Developing
      expect(roadmap.weeklyPlan.length).toBe(1) // 2 topics / minimum 2 topics per week = 1 week
      expect(roadmap.keyFocusAreas).toContain('Algebra')
    })
  })

  describe('getSpacedRepetitionRecommendations', () => {
    it('should use ML DKT recommendations when available and priority > 50', async () => {
      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue([
        { topic_name: 'Calculus', priority: 85, expected_accuracy: 45 },
      ])
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([
        {
          topicName: 'Calculus',
          totalAttempts: 5,
          accuracy: 80,
          lastAttemptAt: new Date(Date.now() - 86400000 * 5),
        },
      ])

      const recs = await service.getSpacedRepetitionRecommendations('user-1')

      expect(recs.length).toBe(1)
      expect(recs[0].topicName).toBe('Calculus')
      expect(recs[0].priority).toBe(85)
      expect(recs[0].reason).toContain('ML predicts knowledge decay')
    })

    it('should fallback to forgetting curve heuristic when ML is unavailable', async () => {
      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue(null)
      // Accuracy = 50%, accuracyFactor = 2, totalAttempts = 5 -> attemptFactor = 2 -> intervalIndex = 4 (30 days)
      // Let's set daysSinceAttempt = 35 days (>= 30 days interval -> due!)
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([
        {
          topicName: 'Algebra',
          totalAttempts: 5,
          accuracy: 50,
          lastAttemptAt: new Date(Date.now() - 86400000 * 35),
        },
      ])

      const recs = await service.getSpacedRepetitionRecommendations('user-1')

      expect(recs.length).toBe(1)
      expect(recs[0].topicName).toBe('Algebra')
      expect(recs[0].reason).toContain('Due for review')
    })
  })
})
