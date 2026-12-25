import { RecommendationService, StudyRecommendation, TestRecommendation, ImprovementRoadmap } from '../../src/services/RecommendationService'
import { prisma } from '../../src/prismaClient'
import { topicPerformanceService } from '../../src/services/TopicPerformanceService'
import { cacheService } from '../../src/services/CacheService'
import { conductorClient } from '../../src/services/ml/ConductorClient'

// Mock dependencies
jest.mock('../../src/prismaClient', () => ({
  prisma: {
    userExamPreference: {
      findUnique: jest.fn(),
    },
    test: {
      findMany: jest.fn(),
    },
    topicPerformance: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
  },
}))

jest.mock('../../src/services/TopicPerformanceService', () => ({
  topicPerformanceService: {
    getWeakTopics: jest.fn(),
    getTopicsDueForReview: jest.fn(),
    getTopicMasteryMap: jest.fn(),
  },
}))

jest.mock('../../src/services/CacheService', () => ({
  cacheService: {
    getOrSet: jest.fn(),
    recommendationStudyKey: jest.fn((userId) => `rec:study:${userId}`),
    recommendationTestKey: jest.fn((userId) => `rec:test:${userId}`),
    recommendationRoadmapKey: jest.fn((userId) => `rec:roadmap:${userId}`),
    recommendationSpacedKey: jest.fn((userId) => `rec:spaced:${userId}`),
  },
}))

jest.mock('../../src/services/ml/ConductorClient', () => ({
  conductorClient: {
    getDktRecommendations: jest.fn(),
  },
}))

describe('RecommendationService — Personalized Learning Recommendations', () => {
  let service: RecommendationService

  beforeEach(() => {
    service = new RecommendationService()
    jest.clearAllMocks()
  })

  // ─── getStudyRecommendations ─────────────────────────────────────────────────
  describe('getStudyRecommendations', () => {
    const mockUserId = 'user-123'

    it('returns empty array when no weak topics, due topics, or exam preferences', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId)

      expect(result).toEqual([])
    })

    it('prioritizes weak areas with accuracy below target', async () => {
      const weakTopics = [
        {
          topicName: 'Newton Laws',
          subjectName: 'Physics',
          accuracy: 45,
          totalAttempts: 10,
          lastAttemptAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        },
        {
          topicName: 'Thermodynamics',
          subjectName: 'Physics',
          accuracy: 60,
          totalAttempts: 8,
          lastAttemptAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(weakTopics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId, 10)

      expect(result.length).toBe(2)
      // Lower accuracy should have higher priority
      expect(result[0].topicName).toBe('Newton Laws')
      expect(result[0].priority).toBeGreaterThan(result[1].priority)
      expect(result[0].type).toBe('weak_area')
      expect(result[0].reason).toContain('45%')
      expect(result[0].estimatedQuestions).toBeGreaterThan(0)
    })

    it('includes review_due topics from spaced repetition', async () => {
      const dueTopics = [
        {
          topicName: 'Kinematics',
          subjectName: 'Physics',
          accuracy: 85,
          totalAttempts: 15,
          lastAttemptAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue(dueTopics)
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId)

      expect(result.length).toBe(1)
      expect(result[0].topicName).toBe('Kinematics')
      expect(result[0].type).toBe('review_due')
      expect(result[0].reason).toContain('Not practiced in')
      expect(result[0].estimatedQuestions).toBe(5)
    })

    it('filters by active exam preferences when set', async () => {
      const weakTopics = [
        { topicName: 'Physics Topic', subjectName: 'Physics', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
        { topicName: 'Chemistry Topic', subjectName: 'Chemistry', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(weakTopics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue({
        subjectIds: ['phys-1'],
        exam: {
          subjects: [
            { id: 'phys-1', name: 'Physics', topics: [{ id: 't1', name: 'Physics Topic' }] },
            { id: 'chem-1', name: 'Chemistry', topics: [{ id: 't2', name: 'Chemistry Topic' }] },
          ],
        },
      })
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId)

      // Only Physics topic should be included (matches subjectIds)
      expect(result.length).toBe(1)
      expect(result[0].topicName).toBe('Physics Topic')
    })

    it('adds new_topic recommendations for untried topics in exam preference', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue({
        subjectIds: [],
        exam: {
          subjects: [
            {
              id: 'phys-1',
              name: 'Physics',
              topics: [
                { id: 't1', name: 'Newton Laws' },
                { id: 't2', name: 'Thermodynamics' },
              ],
            },
          ],
        },
      })
      ;(prisma.topicPerformance.findUnique as jest.Mock).mockResolvedValue(null) // No existing performance
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId)

      expect(result.length).toBe(2)
      expect(result.every(r => r.type === 'new_topic')).toBe(true)
      expect(result[0].priority).toBe(30)
      expect(result[0].currentAccuracy).toBe(0)
      expect(result[0].reason).toContain('New topic')
    })

    it('does not duplicate topics across weak, due, and new categories', async () => {
      const sharedTopic = {
        topicName: 'Shared Topic',
        subjectName: 'Physics',
        accuracy: 50,
        totalAttempts: 5,
        lastAttemptAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      }

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([sharedTopic])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([sharedTopic])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId)

      // Should only appear once (as weak_area, higher priority)
      expect(result.length).toBe(1)
      expect(result[0].topicName).toBe('Shared Topic')
      expect(result[0].type).toBe('weak_area')
    })

    it('respects limit parameter', async () => {
      const manyTopics = Array.from({ length: 20 }, (_, i) => ({
        topicName: `Topic ${i}`,
        subjectName: 'Physics',
        accuracy: 50 - i,
        totalAttempts: 5,
        lastAttemptAt: new Date(),
      }))

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(manyTopics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId, 5)

      expect(result.length).toBe(5)
    })

    it('sorts by priority descending', async () => {
      const topics = [
        { topicName: 'Low Priority', subjectName: 'Physics', accuracy: 75, totalAttempts: 2, lastAttemptAt: new Date() },
        { topicName: 'High Priority', subjectName: 'Physics', accuracy: 25, totalAttempts: 10, lastAttemptAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(topics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations(mockUserId)

      expect(result[0].topicName).toBe('High Priority')
      expect(result[0].priority).toBeGreaterThan(result[1].priority)
    })

    it('uses cache with 5-minute TTL', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)

      await service.getStudyRecommendations(mockUserId)

      expect(cacheService.getOrSet).toHaveBeenCalledWith(
        `rec:study:${mockUserId}`,
        expect.any(Function),
        300
      )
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

  // ─── getNextTestRecommendation ────────────────────────────────────────────────
  describe('getNextTestRecommendation', () => {
    const mockUserId = 'user-123'

    it('returns empty array when no weak topics and no tests found', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue([])
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getNextTestRecommendation(mockUserId)

      expect(result).toEqual([])
    })

    it('recommends tests matching weak topic tags', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([
        { topicName: 'Newton Laws', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
      ])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue({ examId: 'exam-1' })
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'test-1',
          title: 'Physics Mechanics Mock',
          difficulty: 'MEDIUM',
          mode: 'mock',
          timeLimit: 60,
          _count: { questions: 50 },
          questions: [{ tags: ['Newton Laws', 'Kinematics'] }, { tags: ['Thermodynamics'] }],
        },
        {
          id: 'test-2',
          title: 'Chemistry Mock',
          difficulty: 'HARD',
          mode: 'mock',
          timeLimit: 90,
          _count: { questions: 30 },
          questions: [{ tags: ['Organic Chemistry'] }, { tags: ['Physical Chemistry'] }],
        },
      ])
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getNextTestRecommendation(mockUserId)

      expect(result.length).toBe(2)
      // Test-1 should rank higher (covers Newton Laws)
      expect(result[0].testId).toBe('test-1')
      expect(result[0].matchScore).toBeGreaterThan(result[1].matchScore)
      expect(result[0].reason).toContain('Newton Laws')
    })

    it('filters by user target exam ID', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([
        { topicName: 'Newton Laws', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
      ])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue({ examId: 'jee-main' })
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'test-1',
          title: 'JEE Mechanics',
          difficulty: 'MEDIUM',
          mode: 'mock',
          timeLimit: 60,
          _count: { questions: 50 },
          questions: [{ tags: ['Newton Laws'] }],
        },
      ])
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getNextTestRecommendation(mockUserId)

      expect(prisma.test.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ examId: 'jee-main' }),
        })
      )
    })

    it('calculates matchScore based on tag overlap', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([
        { topicName: 'Topic A', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
        { topicName: 'Topic B', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
      ])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'test-1',
          title: 'Test 1',
          difficulty: 'EASY',
          mode: 'mock',
          timeLimit: 30,
          _count: { questions: 10 },
          questions: [{ tags: ['Topic A', 'Topic B', 'Topic C'] }],
        },
        {
          id: 'test-2',
          title: 'Test 2',
          difficulty: 'EASY',
          mode: 'mock',
          timeLimit: 30,
          _count: { questions: 10 },
          questions: [{ tags: ['Topic A'] }],
        },
        {
          id: 'test-3',
          title: 'Test 3',
          difficulty: 'EASY',
          mode: 'mock',
          timeLimit: 30,
          _count: { questions: 10 },
          questions: [{ tags: ['Topic X', 'Topic Y'] }],
        },
      ])
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getNextTestRecommendation(mockUserId)

      // test-1: 2/3 = 66%, test-2: 1/1 = 100%, test-3: 0/2 = 0%
      expect(result[0].testId).toBe('test-2') // 100% match
      expect(result[1].testId).toBe('test-1') // 66% match
      expect(result[2].testId).toBe('test-3') // 0% match
    })

    it('uses cache with 5-minute TTL', async () => {
      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(prisma.test.findMany as jest.Mock).mockResolvedValue([])
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      await service.getNextTestRecommendation(mockUserId)

      expect(cacheService.getOrSet).toHaveBeenCalledWith(
        `rec:test:${mockUserId}`,
        expect.any(Function),
        300
      )
    })
  })

  // ─── getImprovementRoadmap ──────────────────────────────────────────────────
  describe('getImprovementRoadmap', () => {
    const mockUserId = 'user-123'

    it('generates roadmap with weekly plan', async () => {
      const mockMastery = {
        overallAccuracy: 55,
        weakTopics: [
          { topicName: 'Weak Topic 1', accuracy: 30, totalAttempts: 10, strengthLevel: 'weak' },
          { topicName: 'Weak Topic 2', accuracy: 45, totalAttempts: 8, strengthLevel: 'weak' },
        ],
        topics: [
          { topicName: 'Developing Topic', accuracy: 55, totalAttempts: 5, strengthLevel: 'developing' },
          { topicName: 'Proficient Topic', accuracy: 75, totalAttempts: 10, strengthLevel: 'proficient' },
        ],
      }

      ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue(mockMastery)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getImprovementRoadmap(mockUserId, 4)

      expect(result.currentLevel).toBe('Developing')
      expect(result.targetLevel).toBe('Intermediate')
      expect(result.weeklyPlan.length).toBeLessThanOrEqual(4)
      expect(result.weeklyPlan[0]).toHaveProperty('week', 1)
      expect(result.weeklyPlan[0]).toHaveProperty('focusTopics')
      expect(result.weeklyPlan[0]).toHaveProperty('recommendedTests')
      expect(result.weeklyPlan[0]).toHaveProperty('targetAccuracy')
      expect(result.weeklyPlan[0]).toHaveProperty('description')
      expect(result.keyFocusAreas).toContain('Weak Topic 1')
      expect(result.keyFocusAreas).toContain('Weak Topic 2')
    })

    it('handles Beginner level correctly', async () => {
      const mockMastery = {
        overallAccuracy: 25,
        weakTopics: [
          { topicName: 'Topic 1', accuracy: 20, totalAttempts: 5, strengthLevel: 'weak' },
        ],
        topics: [],
      }

      ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue(mockMastery)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getImprovementRoadmap(mockUserId)

      expect(result.currentLevel).toBe('Beginner')
      expect(result.targetLevel).toBe('Developing')
    })

    it('handles Expert level correctly', async () => {
      const mockMastery = {
        overallAccuracy: 95,
        weakTopics: [],
        topics: [
          { topicName: 'Topic 1', accuracy: 95, totalAttempts: 20, strengthLevel: 'mastered' },
        ],
      }

      ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue(mockMastery)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getImprovementRoadmap(mockUserId)

      expect(result.currentLevel).toBe('Expert')
      expect(result.targetLevel).toBe('Expert')
    })

    it('includes developing topics with 3+ attempts', async () => {
      const mockMastery = {
        overallAccuracy: 65,
        weakTopics: [],
        topics: [
          { topicName: 'Developing Topic', accuracy: 55, totalAttempts: 5, strengthLevel: 'developing' },
          { topicName: 'New Topic', accuracy: 60, totalAttempts: 1, strengthLevel: 'developing' }, // < 3 attempts
        ],
      }

      ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue(mockMastery)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getImprovementRoadmap(mockUserId, 4)

      const allFocusTopics = result.weeklyPlan.flatMap(w => w.focusTopics)
      expect(allFocusTopics).toContain('Developing Topic')
      // 'New Topic' has < 3 attempts, should not be in developing
      // (it would only appear if it were in weakTopics)
    })

    it('uses cache with 5-minute TTL', async () => {
      ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue({
        overallAccuracy: 50,
        weakTopics: [],
        topics: [],
      })
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      await service.getImprovementRoadmap(mockUserId)

      expect(cacheService.getOrSet).toHaveBeenCalledWith(
        `rec:roadmap:${mockUserId}`,
        expect.any(Function),
        300
      )
    })
  })

  // ─── getSpacedRepetitionRecommendations ─────────────────────────────────────
  describe('getSpacedRepetitionRecommendations', () => {
    const mockUserId = 'user-123'

    it('uses ML recommendations when available and priority > 50', async () => {
      const mockTopics = [
        { topicName: 'ML Topic', subjectName: 'Physics', accuracy: 60, totalAttempts: 5, lastAttemptAt: new Date() },
      ]

      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue([
        { topic_name: 'ML Topic', priority: 75, expected_accuracy: 50 },
      ])
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue(mockTopics)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getSpacedRepetitionRecommendations(mockUserId)

      expect(result.length).toBe(1)
      expect(result[0].topicName).toBe('ML Topic')
      expect(result[0].priority).toBe(75)
      expect(result[0].reason).toContain('ML predicts knowledge decay')
    })

    it('falls back to heuristic when ML recommendations unavailable', async () => {
      const mockTopics = [
        { topicName: 'Heuristic Topic', subjectName: 'Physics', accuracy: 50, totalAttempts: 3, lastAttemptAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000) },
      ]

      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue(null)
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue(mockTopics)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getSpacedRepetitionRecommendations(mockUserId)

      expect(result.length).toBe(1)
      expect(result[0].priority).toBeGreaterThan(0)
      expect(result[0].reason).toContain('Due for review')
    })

    it('skips topics without lastAttemptAt', async () => {
      const mockTopics = [
        { topicName: 'No Date Topic', subjectName: 'Physics', accuracy: 50, totalAttempts: 3, lastAttemptAt: null },
      ]

      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue(null)
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue(mockTopics)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getSpacedRepetitionRecommendations(mockUserId)

      expect(result).toEqual([])
    })

    it('calculates heuristic priority based on accuracy, attempts, and interval', async () => {
      const mockTopics = [
        { topicName: 'Low Acc Topic', subjectName: 'Physics', accuracy: 25, totalAttempts: 10, lastAttemptAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        { topicName: 'High Acc Topic', subjectName: 'Physics', accuracy: 85, totalAttempts: 5, lastAttemptAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) },
      ]

      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue(null)
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue(mockTopics)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getSpacedRepetitionRecommendations(mockUserId)

      // Low accuracy + many attempts + overdue = higher priority
      expect(result.length).toBeGreaterThanOrEqual(1)
      expect(result[0].topicName).toBe('Low Acc Topic')
      if (result.length > 1) {
        expect(result[0].priority).toBeGreaterThanOrEqual(result[1].priority)
      }
    })

    it('uses cache with 5-minute TTL', async () => {
      ;(conductorClient.getDktRecommendations as jest.Mock).mockResolvedValue(null)
      ;(prisma.topicPerformance.findMany as jest.Mock).mockResolvedValue([])
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      await service.getSpacedRepetitionRecommendations(mockUserId)

      expect(cacheService.getOrSet).toHaveBeenCalledWith(
        `rec:spaced:${mockUserId}`,
        expect.any(Function),
        300
      )
    })
  })

  // ─── Private Helper Methods (tested via public methods) ──────────────────────
  describe('calculatePriority (via public methods)', () => {
    it('gives higher priority to lower accuracy for weak areas', async () => {
      const topics = [
        { topicName: 'Acc 20', subjectName: 'Physics', accuracy: 20, totalAttempts: 5, lastAttemptAt: new Date() },
        { topicName: 'Acc 70', subjectName: 'Physics', accuracy: 70, totalAttempts: 5, lastAttemptAt: new Date() },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(topics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations('user-1')

      expect(result[0].topicName).toBe('Acc 20')
      expect(result[0].priority).toBeGreaterThan(result[1].priority)
    })

    it('increases priority with more attempts (engagement)', async () => {
      const topics = [
        { topicName: '5 attempts', subjectName: 'Physics', accuracy: 40, totalAttempts: 5, lastAttemptAt: new Date() },
        { topicName: '20 attempts', subjectName: 'Physics', accuracy: 40, totalAttempts: 20, lastAttemptAt: new Date() },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(topics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations('user-1')

      // Results sorted by priority descending - 20 attempts should be first (higher priority)
      expect(result[0].topicName).toBe('20 attempts')
      expect(result[0].priority).toBeGreaterThanOrEqual(result[1].priority)
    })
  })

  describe('estimateQuestionsNeeded (via public methods)', () => {
    it('estimates 0 questions when already at target', async () => {
      const weakTopics = [
        { topicName: 'Mastered', subjectName: 'Physics', accuracy: 85, totalAttempts: 10, lastAttemptAt: new Date() },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(weakTopics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations('user-1')

      expect(result[0].estimatedQuestions).toBe(0)
    })

    it('estimates ~2 questions per percentage point gap', async () => {
      const weakTopics = [
        { topicName: 'Needs Work', subjectName: 'Physics', accuracy: 60, totalAttempts: 5, lastAttemptAt: new Date() },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(weakTopics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations('user-1')

      // Gap: 80 - 60 = 20 points → ~40 questions (but minimum 5)
      expect(result[0].estimatedQuestions).toBe(40)
    })

    it('returns minimum 5 questions for small gaps', async () => {
      const weakTopics = [
        { topicName: 'Almost There', subjectName: 'Physics', accuracy: 78, totalAttempts: 5, lastAttemptAt: new Date() },
      ]

      ;(topicPerformanceService.getWeakTopics as jest.Mock).mockResolvedValue(weakTopics)
      ;(topicPerformanceService.getTopicsDueForReview as jest.Mock).mockResolvedValue([])
      ;(prisma.userExamPreference.findUnique as jest.Mock).mockResolvedValue(null)
      ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

      const result = await service.getStudyRecommendations('user-1')

      expect(result[0].estimatedQuestions).toBe(5)
    })
  })

  describe('determineLevel / getNextLevel (via roadmap)', () => {
    it('maps accuracy ranges to correct levels', async () => {
      const testCases = [
        { accuracy: 95, expected: 'Expert' },
        { accuracy: 80, expected: 'Advanced' },
        { accuracy: 65, expected: 'Intermediate' },
        { accuracy: 50, expected: 'Developing' },
        { accuracy: 25, expected: 'Beginner' },
        { accuracy: -1, expected: 'Beginner' },
        { accuracy: NaN, expected: 'Beginner' },
      ]

      for (const { accuracy, expected } of testCases) {
        ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue({
          overallAccuracy: accuracy,
          weakTopics: [],
          topics: [],
        })
        ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

        const result = await service.getImprovementRoadmap('user-1')
        expect(result.currentLevel).toBe(expected)
      }
    })

    it('progresses levels correctly', async () => {
      const levelTests = [
        { accuracy: 25, current: 'Beginner', target: 'Developing' },
        { accuracy: 40, current: 'Developing', target: 'Intermediate' },
        { accuracy: 65, current: 'Intermediate', target: 'Advanced' },
        { accuracy: 80, current: 'Advanced', target: 'Expert' },
        { accuracy: 95, current: 'Expert', target: 'Expert' },
      ]

      for (const { accuracy, current, target } of levelTests) {
        ;(topicPerformanceService.getTopicMasteryMap as jest.Mock).mockResolvedValue({
          overallAccuracy: accuracy,
          weakTopics: [],
          topics: [],
        })
        ;(cacheService.getOrSet as jest.Mock).mockImplementation(async (_key, factory) => factory())

        const result = await service.getImprovementRoadmap('user-1')
        expect(result.currentLevel).toBe(current)
        expect(result.targetLevel).toBe(target)
      }
    })
  })
})