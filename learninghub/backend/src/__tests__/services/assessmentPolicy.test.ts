import { compilePaper, scoreSummary, numericalMatch } from '../../services/assessmentPolicy'
import { answersMatch, createSeededRng } from '../../utils/testsHelper'

describe('assessment policy', () => {
  it('matches exhaustive sorting for 400 reproducible papers, including ties, empty sections and uncapped questions', () => {
    const rand = createSeededRng('assessment-maxima-v1')
    const int = (n: number) => Math.floor(rand() * n)
    for (let i = 0; i < 400; i++) {
      const sections = Array.from({ length: int(14) }, (_, k) => ({
        id: String(k),
        maxQuestionsToAttempt: rand() < 0.2 ? null : int(12),
      }))
      const questions = Array.from({ length: int(250) }, () => ({
        sectionId: sections[int(sections.length + 1)]?.id ?? null,
        points: int(19),
      }))
      const reference =
        questions.filter(q => q.sectionId === null).reduce((n, q) => n + q.points, 0) +
        sections.reduce((total, s) => {
          const scores = questions
            .filter(q => q.sectionId === s.id)
            .map(q => q.points)
            .sort((a, b) => b - a)
          return (
            total +
            scores.slice(0, s.maxQuestionsToAttempt || scores.length).reduce((n, v) => n + v, 0)
          )
        }, 0)
      const actual = compilePaper(questions, sections)
      expect(actual.totalPoints).toBe(reference)
      expect([...actual.caps]).toEqual(
        sections.filter(s => s.maxQuestionsToAttempt).map(s => [s.id, s.maxQuestionsToAttempt])
      )
    }
  })

  it('applies the timeout once to raw credit after negative marking and respects the attempt maximum', () => {
    expect(scoreSummary(14, 20, 51, true)).toEqual({ score: 10, percentage: 50, passed: false })
    expect(scoreSummary(14, 20, 50, true).passed).toBe(true)
    expect(scoreSummary(14, 20, 60, false)).toEqual({ score: 14, percentage: 70, passed: true })
    expect(scoreSummary(-1.5, 20, 60, false).score).toBe(0)
    expect(scoreSummary(101, 20, 60, false).percentage).toBe(100)
    expect(scoreSummary(29, 100, 29, false)).toEqual({ score: 29, percentage: 29, passed: true })
    expect(scoreSummary(0, 0, 0, false)).toEqual({ score: 0, percentage: 0, passed: false })
  })

  it.each([
    ['-4.04', '-4', true],
    ['-4.041', '-4', false],
    ['.001', '0', true],
    ['1e-3', '0.001', true],
    ['+10.1', '10 m/s', true],
    ['  ', '0', false],
    ['10x', '10', false],
    ['0x10', '16', false],
    ['1e309', '1e309', false],
    ['236', '2*3=6', false],
    ['1', '', false],
  ] as const)('checks %s against %s', (answer, key, expected) => {
    expect(numericalMatch([answer], key)).toBe(expected)
  })

  it('requires a single numeric response and unambiguous fallback', () => {
    expect(numericalMatch(['2', '3'], '2')).toBe(false)
    expect(numericalMatch(['-7.5'], undefined, 'The value is -7.5 m')).toBe(true)
    expect(numericalMatch(['4'], undefined, '2 + 2 = 4')).toBe(false)
  })

  it('matches unordered selections without accepting substitutions or excess copies', () => {
    expect(answersMatch(['b', 'a', 'a'], ['a', 'b', 'a'])).toBe(true)
    expect(answersMatch(['a', 'a'], ['a', 'b'])).toBe(false)
    expect(answersMatch(['b'], ['a', 'b'])).toBe(false)
    expect(answersMatch(['__proto__', 'constructor'], ['constructor', '__proto__'])).toBe(true)
  })
})
