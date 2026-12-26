import { CodeHarness } from '../utils/codeHarness'
import { CodeSandboxService } from '../services/CodeSandboxService'
import { DuelEngine, ARENA_DUEL_PROBLEMS } from '../services/DuelService'
import { SpacedRepetitionEngine } from '../engines/learning/SpacedRepetitionEngine'
import { BayesianKnowledgeTracingService } from '../engines/analytics/BayesianKnowledgeTracingService'

describe('Core Engines Phase B & DSA Hardening Test Suite', () => {
  describe('CodeHarness Builder', () => {
    it('detects JavaScript function declarations correctly', () => {
      const code = `
        function twoSum(nums, target) {
          return [0, 1];
        }
      `
      const fnName = CodeHarness.detectFunctionName(code, 'javascript')
      expect(fnName).toBe('twoSum')
    })

    it('detects JavaScript arrow function declarations correctly', () => {
      const code = `
        const lengthOfLongestSubstring = (s) => {
          return s.length;
        };
      `
      const fnName = CodeHarness.detectFunctionName(code, 'javascript')
      expect(fnName).toBe('lengthOfLongestSubstring')
    })

    it('detects Python function definitions correctly', () => {
      const code = `
def isValid(s):
    return True
      `
      const fnName = CodeHarness.detectFunctionName(code, 'python')
      expect(fnName).toBe('isValid')
    })

    it('extracts arguments from object or array input formats', () => {
      const objInput = { nums: [2, 7, 11, 15], target: 9 }
      const extractedFromObj = CodeHarness.extractArguments(objInput)
      expect(extractedFromObj).toEqual([[2, 7, 11, 15], 9])

      const arrInput = [[1, 2], 3]
      const extractedFromArr = CodeHarness.extractArguments(arrInput)
      expect(extractedFromArr).toEqual([[1, 2], 3])

      const strInput = '()'
      const extractedFromStr = CodeHarness.extractArguments(strInput)
      expect(extractedFromStr).toEqual(['()'])
    })

    it('builds executable harness for JavaScript with return value logging', () => {
      const code = 'function twoSum(nums, target) { return [0, 1]; }'
      const { wrappedCode } = CodeHarness.buildHarness({
        code,
        language: 'javascript',
        input: { nums: [2, 7, 11, 15], target: 9 },
      })

      expect(wrappedCode).toContain('Antigravity Algorithmic Execution Harness')
      expect(wrappedCode).toContain('twoSum')
      expect(wrappedCode).toContain('JSON.stringify')
    })
  })

  describe('CodeSandboxService Semantic Comparison', () => {
    it('evaluates array return values accurately via deep comparison', () => {
      expect(CodeSandboxService.compareOutput('[0, 1]', [0, 1])).toBe(true)
      expect(CodeSandboxService.compareOutput('[1, 0]', [0, 1])).toBe(false)
      expect(CodeSandboxService.compareOutput('[0, 1, 2]', [0, 1])).toBe(false)
    })

    it('evaluates boolean outputs accurately and prevents string mismatch', () => {
      expect(CodeSandboxService.compareOutput('true', true)).toBe(true)
      expect(CodeSandboxService.compareOutput('false', false)).toBe(true)
      expect(CodeSandboxService.compareOutput('true', false)).toBe(false)
      expect(CodeSandboxService.compareOutput('', true)).toBe(false)
    })

    it('evaluates numeric outputs accurately', () => {
      expect(CodeSandboxService.compareOutput('42', 42)).toBe(true)
      expect(CodeSandboxService.compareOutput(' 42 \n', 42)).toBe(true)
      expect(CodeSandboxService.compareOutput('43', 42)).toBe(false)
      expect(CodeSandboxService.compareOutput('', 42)).toBe(false)
    })

    it('strictly rejects empty output when expected output is non-empty', () => {
      expect(CodeSandboxService.compareOutput('', [0, 1])).toBe(false)
      expect(CodeSandboxService.compareOutput('   \n  ', true)).toBe(false)
      expect(CodeSandboxService.compareOutput('', 'hello')).toBe(false)
      expect(CodeSandboxService.compareOutput(undefined as any, 'hello')).toBe(false)
    })

    it('executes JavaScript algorithms in sandbox and grades correctly', async () => {
      const code = `
        function twoSum(nums, target) {
          const map = new Map();
          for (let i = 0; i < nums.length; i++) {
            const comp = target - nums[i];
            if (map.has(comp)) return [map.get(comp), i];
            map.set(nums[i], i);
          }
          return [];
        }
      `
      const testCases = [
        { input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1] },
        { input: { nums: [3, 2, 4], target: 6 }, expected: [1, 2] },
      ]

      const result = await CodeSandboxService.execute({
        code,
        language: 'javascript',
        testCases,
      })

      expect(result.status).toBe('accepted')
      expect(result.testCasesPassed).toBe(2)
      expect(result.testCasesTotal).toBe(2)
    })

    it('detects incorrect logic and returns wrong_answer without false positives', async () => {
      const brokenCode = `
        function twoSum(nums, target) {
          return [99, 99]; // Always wrong
        }
      `
      const testCases = [
        { input: { nums: [2, 7, 11, 15], target: 9 }, expected: [0, 1] },
      ]

      const result = await CodeSandboxService.execute({
        code: brokenCode,
        language: 'javascript',
        testCases,
      })

      expect(result.status).toBe('wrong_answer')
      expect(result.testCasesPassed).toBe(0)
    })
  })

  describe('DuelEngine Match Expiry & Anti-Cheat Safeguards', () => {
    it('automatically expires timed-out matches and unlocks players', () => {
      const p1 = DuelEngine.getOrCreateProfile('test-user-1', 'UserOne')
      const p2 = DuelEngine.getOrCreateProfile('test-user-2', 'UserTwo')

      const match = DuelEngine.spawnGhostMatch('test-user-1', 'UserOne')
      expect(match).toBeDefined()

      // Artificially age the match past durationSeconds
      match.startedAt = Date.now() - (match.durationSeconds + 10) * 1000

      const isExpired = DuelEngine.checkAndExpireMatch(match)
      expect(isExpired).toBe(true)
      expect(match.status).toBe('FINISHED')
      expect(match.endReason).toBe('TIMEOUT')

      // Player should no longer be locked
      const activeMatch = DuelEngine.getActiveMatchForUser('test-user-1')
      expect(activeMatch).toBeNull()
    })
  })

  describe('SpacedRepetitionEngine Retention Horizons', () => {
    it('enforces a maximum 60-day interval ceiling for continuous retention', () => {
      const engine = new SpacedRepetitionEngine()
      // Quality 5, large previous interval of 100 days, easeFactor 2.5
      const result = engine.calculateSM2(5, 100, 2.5, 5)
      expect(result.intervalDays).toBeLessThanOrEqual(60)
    })
  })

  describe('BayesianKnowledgeTracingService Computations', () => {
    it('increases mastery probability upon correct response', () => {
      const bkt = new BayesianKnowledgeTracingService()
      const initialProb = 0.3
      const nextProb = bkt.calculateNextProbability(initialProb, true)
      expect(nextProb).toBeGreaterThan(initialProb)
      expect(nextProb).toBeLessThanOrEqual(1.0)
    })

    it('decreases mastery probability upon incorrect response', () => {
      const bkt = new BayesianKnowledgeTracingService()
      const initialProb = 0.7
      const nextProb = bkt.calculateNextProbability(initialProb, false)
      expect(nextProb).toBeLessThan(initialProb)
      expect(nextProb).toBeGreaterThanOrEqual(0.0)
    })
  })
})
