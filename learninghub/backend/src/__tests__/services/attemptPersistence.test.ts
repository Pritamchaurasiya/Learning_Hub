import { describe, expect, it } from '@jest/globals'
import { preserveLockedSectionAnswers } from '../../services/attemptPersistence'

describe('preserveLockedSectionAnswers', () => {
  const questions = [
    { id: 'q-locked', sectionId: 'section-1' },
    { id: 'q-unanswered', sectionId: 'section-1' },
    { id: 'q-active', sectionId: 'section-2' },
    { id: 'q-unsectioned', sectionId: null },
  ]

  it('restores saved answers for locked sections and rejects post-lock edits', () => {
    const result = preserveLockedSectionAnswers(
      {
        'q-locked': 'tampered-option',
        'q-unanswered': 'new-answer-after-lock',
        'q-active': 'valid-new-answer',
      },
      questions,
      [
        {
          questionId: 'q-locked',
          selectedOptions: ['original-option'],
          textAnswer: null,
        },
      ],
      ['section-1']
    )

    expect(result).toEqual({
      'q-locked': ['original-option'],
      'q-unanswered': [],
      'q-active': 'valid-new-answer',
    })
  })

  it('does not alter answers from unlocked or unsectioned questions', () => {
    const submitted = {
      'q-active': ['option-a', 'option-b'],
      'q-unsectioned': 'free-text',
    }
    expect(preserveLockedSectionAnswers(submitted, questions, [], ['section-1'])).toEqual({
      ...submitted,
      'q-locked': [],
      'q-unanswered': [],
    })
  })

  it('preserves previously saved free-text answers in a locked section', () => {
    expect(
      preserveLockedSectionAnswers(
        { 'q-locked': 'tampered' },
        questions,
        [{ questionId: 'q-locked', selectedOptions: [], textAnswer: 'server-saved response' }],
        ['section-1']
      )
    ).toEqual({ 'q-locked': 'server-saved response', 'q-unanswered': [] })
  })
})
