import { describe, it, expect, beforeEach, vi } from 'vitest'
import { examContentService } from './examContentService'
import * as apiModule from '../utils/api'

describe('examContentService — International Exam Tracks & Curriculums', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  describe('getPYQs', () => {
    it('constructs query params and returns paginated PYQs', async () => {
      const mockResponse = {
        status: 'success',
        data: [
          {
            id: 'pyq-1',
            examType: 'JEE_MAIN',
            year: 2024,
            paper: 'Paper 1',
            subject: 'Physics',
            question: 'What is angular momentum?',
            options: ['L = r x p', 'L = m v', 'L = I omega^2', 'L = F x r'],
            answer: 'L = r x p',
            explanation: 'Definition of angular momentum',
            difficulty: 'MEDIUM',
            marks: 4,
            tags: ['rotation', 'angular-momentum'],
          },
        ],
        meta: { total: 1, page: 1, pages: 1 },
      }
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce(mockResponse)

      const result = await examContentService.getPYQs({
        examType: 'JEE_MAIN',
        year: 2024,
        subject: 'Physics',
        page: 1,
        limit: 10,
      })

      expect(apiModule.fetchApi).toHaveBeenCalledWith(
        expect.stringContaining('/exam-content/pyqs?')
      )
      expect(result.data).toHaveLength(1)
      expect(result.data[0].id).toBe('pyq-1')
      expect(result.meta.total).toBe(1)
    })
  })

  describe('getPYQById', () => {
    it('fetches a single PYQ by its identifier', async () => {
      const mockItem = {
        id: 'pyq-test-101',
        examType: 'GATE_CS',
        year: 2023,
        paper: 'Set 1',
        subject: 'Data Structures',
        question: 'Time complexity of quicksort average case?',
        options: ['O(N log N)', 'O(N^2)', 'O(N)', 'O(log N)'],
        answer: 'O(N log N)',
        explanation: 'Average case pivot split produces O(N log N)',
        difficulty: 'EASY',
        marks: 2,
        tags: ['algorithms', 'quicksort'],
      }
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce({
        status: 'success',
        data: mockItem,
      })

      const res = await examContentService.getPYQById('pyq-test-101')
      expect(apiModule.fetchApi).toHaveBeenCalledWith('/exam-content/pyqs/pyq-test-101')
      expect(res.data.id).toBe('pyq-test-101')
      expect(res.data.answer).toBe('O(N log N)')
    })
  })

  describe('getFormulas', () => {
    it('retrieves formulas with filter parameters', async () => {
      const mockFormulas = [
        {
          id: 'form-1',
          examType: 'JEE_MAIN',
          subject: 'Physics',
          topic: 'Thermodynamics',
          name: 'First Law of Thermodynamics',
          formula: 'dQ = dU + dW',
          description: 'Conservation of energy in thermodynamic systems',
          examples: ['Isothermal expansion'],
          tags: ['thermo', 'first-law'],
        },
      ]
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce({
        status: 'success',
        data: mockFormulas,
      })

      const res = await examContentService.getFormulas({
        examType: 'JEE_MAIN',
        subject: 'Physics',
        topic: 'Thermodynamics',
      })

      expect(apiModule.fetchApi).toHaveBeenCalledWith(
        expect.stringContaining(
          '/exam-content/formulas?examType=JEE_MAIN&subject=Physics&topic=Thermodynamics'
        )
      )
      expect(res.data).toHaveLength(1)
      expect(res.data[0].name).toBe('First Law of Thermodynamics')
    })
  })

  describe('getRevisionNotes', () => {
    it('fetches revision notes with topic filters', async () => {
      const mockNotes = [
        {
          id: 'note-1',
          examType: 'NEET_UG',
          subject: 'Biology',
          topic: 'Genetics',
          content: 'Mendelian inheritance principles',
          keyPoints: ['Law of Segregation', 'Law of Independent Assortment'],
          tags: ['genetics', 'dna'],
        },
      ]
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce({
        status: 'success',
        data: mockNotes,
      })

      const res = await examContentService.getRevisionNotes({
        examType: 'NEET_UG',
        subject: 'Biology',
      })

      expect(res.data).toHaveLength(1)
      expect(res.data[0].topic).toBe('Genetics')
    })
  })

  describe('getCountries', () => {
    it('returns API response when available', async () => {
      const mockCountries = [
        { id: 'cnt-in', name: 'India', code: 'IN', flagEmoji: '🇮🇳' },
        { id: 'cnt-uk', name: 'United Kingdom', code: 'UK', flagEmoji: '🇬🇧' },
      ]
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce({
        status: 'success',
        data: mockCountries,
      })

      const countries = await examContentService.getCountries()
      expect(countries).toHaveLength(2)
      expect(countries[1].code).toBe('UK')
    })

    it('falls back to curated countries when API fails', async () => {
      vi.spyOn(apiModule, 'fetchApi').mockRejectedValueOnce(new Error('Network error'))

      const countries = await examContentService.getCountries()
      expect(countries).toBeDefined()
      expect(countries.length).toBeGreaterThanOrEqual(3)
      expect(countries.some(c => c.code === 'IN')).toBe(true)
      expect(countries.some(c => c.code === 'US')).toBe(true)
      expect(countries.some(c => c.code === 'GLOBAL')).toBe(true)
    })
  })

  describe('getExams', () => {
    it('returns API exams when request succeeds', async () => {
      const mockExams = [
        { id: 'exam-1', name: 'USMLE Step 1', slug: 'usmle-1', countryId: 'cnt-us' },
      ]
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce({
        status: 'success',
        data: mockExams,
      })

      const exams = await examContentService.getExams({ countryId: 'cnt-us' })
      expect(exams).toHaveLength(1)
      expect(exams[0].name).toBe('USMLE Step 1')
    })

    it('falls back to curated exam catalog and filters by countryId', async () => {
      vi.spyOn(apiModule, 'fetchApi').mockRejectedValueOnce(new Error('Backend offline'))

      const indiaExams = await examContentService.getExams({ countryId: 'cnt-in' })
      expect(indiaExams.length).toBeGreaterThan(0)
      expect(indiaExams.every(e => e.countryId === 'cnt-in')).toBe(true)
      expect(indiaExams.some(e => e.slug === 'gate-cs')).toBe(true)
    })

    it('falls back to curated catalog and filters by search keyword', async () => {
      vi.spyOn(apiModule, 'fetchApi').mockRejectedValueOnce(new Error('Backend offline'))

      const searchResults = await examContentService.getExams({ search: 'FAANG' })
      expect(searchResults.length).toBe(1)
      expect(searchResults[0].slug).toBe('faang-swe')
    })
  })

  describe('getSubjects', () => {
    it('returns API subjects on successful query', async () => {
      const mockSubjects = [{ id: 'sub-ai', name: 'Artificial Intelligence', slug: 'ai' }]
      vi.spyOn(apiModule, 'fetchApi').mockResolvedValueOnce({
        status: 'success',
        data: mockSubjects,
      })

      const subjects = await examContentService.getSubjects('exam-gate-cs')
      expect(subjects).toHaveLength(1)
      expect(subjects[0].name).toBe('Artificial Intelligence')
    })

    it('returns default fallback subjects when network call fails', async () => {
      vi.spyOn(apiModule, 'fetchApi').mockRejectedValueOnce(new Error('500 Server error'))

      const fallbackSubjects = await examContentService.getSubjects('exam-invalid')
      expect(fallbackSubjects).toHaveLength(3)
      expect(fallbackSubjects.some(s => s.slug === 'dsa')).toBe(true)
    })
  })
})
