import { CatAdaptiveService, type ConfidenceLevel, type AbilityBand } from '../../src/services/CatAdaptiveService'

describe('CatAdaptiveService — Adaptive Testing & IRT Engine', () => {
  let catService: CatAdaptiveService

  beforeEach(() => {
    catService = CatAdaptiveService.getInstance()
    catService.resetSessionsForTesting()
  })

  describe('CBM (Confidence-Based Marking) Scoring', () => {
    it('awards +3 points for HIGH confidence correct answer', () => {
      const score = catService.calculateCbmScore(true, 'HIGH')
      expect(score).toBe(3)
    })

    it('awards +2 points for MEDIUM confidence correct answer', () => {
      const score = catService.calculateCbmScore(true, 'MEDIUM')
      expect(score).toBe(2)
    })

    it('awards +1 point for LOW confidence correct answer', () => {
      const score = catService.calculateCbmScore(true, 'LOW')
      expect(score).toBe(1)
    })

    it('penalizes -2 points for HIGH confidence incorrect answer (misconception penalty)', () => {
      const score = catService.calculateCbmScore(false, 'HIGH')
      expect(score).toBe(-2)
    })

    it('penalizes -1 point for MEDIUM confidence incorrect answer', () => {
      const score = catService.calculateCbmScore(false, 'MEDIUM')
      expect(score).toBe(-1)
    })

    it('gives 0 points for LOW confidence incorrect answer (unpenalized guess)', () => {
      const score = catService.calculateCbmScore(false, 'LOW')
      expect(score).toBe(0)
    })
  })

  describe('Theta Normalization & Ability Classification', () => {
    it('normalizes theta of 0.0 to 50', () => {
      const normalized = catService.normalizeTheta(0.0)
      expect(normalized).toBe(50)
    })

    it('normalizes -3.0 theta to 0 and +3.0 theta to 100', () => {
      expect(catService.normalizeTheta(-3.0)).toBe(0)
      expect(catService.normalizeTheta(3.0)).toBe(100)
    })

    it('calculates percentile near 50% for 0.0 theta', () => {
      const p = catService.calculatePercentile(0.0)
      expect(p).toBeCloseTo(50.0, 1)
    })

    it('classifies ability bands correctly across theta range', () => {
      expect(catService.classifyAbilityBand(-2.0)).toBe('BEGINNER')
      expect(catService.classifyAbilityBand(-0.5)).toBe('INTERMEDIATE')
      expect(catService.classifyAbilityBand(0.2)).toBe('PROFICIENT')
      expect(catService.classifyAbilityBand(1.2)).toBe('ADVANCED')
      expect(catService.classifyAbilityBand(2.2)).toBe('MASTER')
    })
  })

  describe('Adaptive Session Lifecycle', () => {
    it('starts a new session with initial stage 1 and theta 0.0', () => {
      const session = catService.startSession('user-123', 'Physics')
      expect(session).toBeDefined()
      expect(session.sessionId).toBeDefined()
      expect(session.userId).toBe('user-123')
      expect(session.subject).toBe('Physics')
      expect(session.stage).toBe(1)
      expect(session.currentTheta).toBe(0.0)
      expect(session.isCompleted).toBe(false)
      expect(session.activeItem).toBeDefined()
    })

    it('retrieves an active session by sessionId', () => {
      const started = catService.startSession('user-456', 'Mathematics')
      const retrieved = catService.getSession(started.sessionId)
      expect(retrieved).toBeDefined()
      expect(retrieved?.sessionId).toBe(started.sessionId)
    })

    it('submits answers, updates ability theta, and advances items', () => {
      const session = catService.startSession('user-789', 'Physics')
      const firstItem = session.activeItem
      expect(firstItem).toBeDefined()
      if (!firstItem) return

      // Submit correct answer with HIGH confidence
      const { session: updatedSession, stepResult } = catService.submitAnswer({
        sessionId: session.sessionId,
        itemId: firstItem.id,
        selectedOptionId: firstItem.correctOptionId,
        confidence: 'HIGH',
        timeSpentSeconds: 45
      })

      expect(stepResult.isCorrect).toBe(true)
      expect(stepResult.cbmScore).toBe(3)
      expect(updatedSession.questionsAnswered).toBe(1)
      expect(updatedSession.currentTheta).toBeGreaterThanOrEqual(0.0)

      const updated = catService.getSession(session.sessionId)
      expect(updated?.responses.length).toBe(1)
      expect(updated?.responses[0].itemId).toBe(firstItem.id)
    })

    it('generates a comprehensive scorecard after test completion or evaluation', () => {
      const session = catService.startSession('user-scorecard', 'Physics')
      const item = session.activeItem
      if (item) {
        catService.submitAnswer({
          sessionId: session.sessionId,
          itemId: item.id,
          selectedOptionId: item.correctOptionId,
          confidence: 'MEDIUM',
          timeSpentSeconds: 30
        })
      }

      const scorecard = catService.generateScorecard(session.sessionId)
      expect(scorecard).toBeDefined()
      expect(scorecard.sessionId).toBe(session.sessionId)
      expect(scorecard.normalizedScore).toBeGreaterThanOrEqual(0)
      expect(scorecard.normalizedScore).toBeLessThanOrEqual(100)
      expect(scorecard.abilityBand).toBeDefined()
      expect(scorecard.cbmBreakdown).toBeDefined()
    })
  })

  describe('Item Bank Statistics & Fisher Information', () => {
    it('returns positive Fisher information for valid theta and items', () => {
      const session = catService.startSession('user-fisher', 'Physics')
      const item = session.activeItem
      if (item) {
        const info = catService.calculateFisherInformation(0.0, item)
        expect(info).toBeGreaterThan(0)
      }
    })

    it('provides item bank summary and distribution', () => {
      const summary = catService.getItemBankSummary()
      expect(Array.isArray(summary)).toBe(true)
      expect(summary.length).toBeGreaterThan(0)

      const stats = catService.getItemBankStats()
      expect(stats.totalItems).toBeGreaterThan(0)
      expect(stats.subjects.length).toBeGreaterThan(0)
    })
  })
})
