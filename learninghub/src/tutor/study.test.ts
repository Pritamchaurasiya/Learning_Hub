import { describe, expect, it, vi } from 'vitest'
import {
  comparison,
  exported,
  excerpts,
  localTurn,
  matchLesson,
  nextQuizPrompt,
  respond,
  topics,
} from './study'

describe('private study tools', () => {
  it.each(topics)('finds $title and keeps the answer out of early exports', lesson => {
    expect(matchLesson(lesson.title)).toBe(lesson)
    const turn = localTurn(lesson.title, 'Quiz', lesson, '')
    const quiz = turn.quiz!
    expect(new Set(quiz.choices).size).toBe(4)
    expect(quiz.choices[quiz.correct]).toBeTruthy()
    const print = () => exported({ id: 'session', turns: [turn] })
    expect(print()).not.toContain(quiz.why)
    expect(nextQuizPrompt(turn)).toBe('')
    turn.choice = quiz.correct
    expect(nextQuizPrompt(turn)).toContain('harder')
    turn.choice = (quiz.correct + 1) % 4
    expect(nextQuizPrompt(turn)).toContain('simpler')
    expect(nextQuizPrompt(turn)).toContain(quiz.choices[turn.choice])
    expect(print()).toContain(quiz.why)
    const guide = localTurn(lesson.title, 'Guide', lesson, '')
    expect(exported({ id: 'session', turns: [guide] })).not.toContain(lesson.takeaway)
  })

  it('selects relevant sentences within a fixed size, including Hindi', () => {
    const notes =
      'Basics. New section. Further notes. Summary. गतिज ऊर्जा। Velocity has a direction.'
    expect(excerpts(notes, 'ऊर्जा velocity')).toContain('गतिज ऊर्जा।\nVelocity has a direction.')
    expect(excerpts('a'.repeat(50000), 'biology').length).toBeLessThanOrEqual(1450)
    expect(matchLesson('Please help me solve this question')).toBeUndefined()
  })

  it('numbers research excerpts in the same order as the results', () => {
    const paper = {
      title: 'A',
      excerpt: 'Text',
      doi: '10.1234/x',
      year: null,
      author: '',
      journal: '',
    }
    expect(comparison([paper, { ...paper, title: 'B' }])).toBe('[1] A\nText\n\n[2] B\nText')
  })

  it('keeps research findings linked to the selected papers and rejects mismatched IDs', async () => {
    const paper = {
      title: 'A',
      excerpt: 'Text',
      doi: '10.1234/x',
      year: null,
      author: '',
      journal: '',
    }
    const research = {
      studies: [{ source: 1, finding: 'Recall improved.', limitation: 'Short follow-up.' }],
      synthesis: 'One study is available.',
      uncertainty: 'Full methods are unavailable.',
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ profile: 'device' }))
      .mockResolvedValueOnce(Response.json({ research }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      const turn = await respond(
        'Compare',
        'Research',
        [],
        'English',
        'Exam prep',
        comparison([paper]),
        new AbortController().signal,
        [paper]
      )
      expect(turn.citations).toEqual([paper])
      expect(exported({ id: 'test', turns: [turn] })).toContain('https://doi.org/10.1234/x')
      fetchMock.mockResolvedValueOnce(Response.json({ profile: 'device' })).mockResolvedValueOnce(
        Response.json({
          research: {
            ...research,
            studies: [{ ...research.studies[0], source: 2 }],
          },
        })
      )
      await expect(
        respond(
          'Compare',
          'Research',
          [],
          'English',
          'Exam prep',
          comparison([paper]),
          new AbortController().signal,
          [paper]
        )
      ).rejects.toThrow('references do not match')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
