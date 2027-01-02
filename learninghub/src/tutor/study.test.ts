import { describe, expect, it, vi } from 'vitest'
import {
  comparison,
  exported,
  excerpts,
  localTurn,
  matchLesson,
  nextQuizPrompt,
  nextLocalLevel,
  answerQuiz,
  firstTryCorrect,
  respond,
  topics,
} from './study'

describe('private study tools', () => {
  it('offers a hint and retry without revealing the answer or inflating first-try scores', () => {
    const turn = localTurn(topics[0].title, 'Quiz', topics[0], '')
    const correct = turn.quiz!.correct
    const wrong = (correct + 1) % 4
    const first = { ...turn, ...answerQuiz(turn, wrong) }
    expect(first.choice).toBeUndefined()
    expect(first.hint).toBe(true)
    expect(answerQuiz(first, wrong)).toEqual({})
    const final = { ...first, ...answerQuiz(first, correct) }
    expect(final.choice).toBe(correct)
    expect(firstTryCorrect(final)).toBe(false)
    expect(nextLocalLevel(final)).toBe(1)
    expect(nextQuizPrompt(final)).toContain(turn.quiz!.choices[wrong])
    expect(answerQuiz(final, wrong)).toEqual({})
    const secondWrong = { ...first, ...answerQuiz(first, (correct + 2) % 4) }
    expect(secondWrong.choice).toBeDefined()
    expect(answerQuiz(turn, -1)).toEqual({})
    expect(answerQuiz(turn, 4)).toEqual({})
  })
  it.each(topics)('adapts offline practice for $title', lesson => {
    const rounds = ([1, 2, 3] as const).map(level =>
      localTurn(lesson.title, 'Quiz', lesson, '', level)
    )
    expect(new Set(rounds.map(t => t.quiz?.prompt)).size).toBe(3)
    for (const turn of rounds) {
      const quiz = turn.quiz!
      expect(new Set(quiz.choices).size).toBe(4)
      expect(quiz.choices[quiz.correct]).toBeTruthy()
      expect(turn.quizTopic).toBe(lesson.id)
    }
    const middle = rounds[1]
    expect(nextLocalLevel({ ...middle, choice: middle.quiz!.correct })).toBe(3)
    expect(nextLocalLevel({ ...middle, choice: (middle.quiz!.correct + 1) % 4 })).toBe(1)
    expect(nextLocalLevel({ ...rounds[0], choice: rounds[0].quiz!.correct })).toBe(2)
    expect(nextLocalLevel({ ...rounds[2], choice: rounds[2].quiz!.correct })).toBeUndefined()
    expect(
      nextLocalLevel({ ...rounds[0], choice: (rounds[0].quiz!.correct + 1) % 4 })
    ).toBeUndefined()
  })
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

it('passes the selected Qwen route only for quick, open-ended Explain requests', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ profile: 'device' }))
    .mockResolvedValueOnce(Response.json({ text: 'A Qwen explanation.' }))
  vi.stubGlobal('fetch', fetchMock)
  try {
    const result = await respond(
      'Explain a simple algebra idea.',
      'Explain',
      [],
      'English',
      'Exam prep',
      '',
      new AbortController().signal,
      undefined,
      {
        deep: false,
        quickModel: 'qwen',
        tools: ['wiki'],
        autoBrief: true,
        autoQuiz: false,
      }
    )
    expect(result.text).toBe('A Qwen explanation.')
    const request = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))
    expect(request).toMatchObject({ mode: 'Explain', depth: 'quick', quickModel: 'qwen' })
  } finally {
    vi.unstubAllGlobals()
  }
})

