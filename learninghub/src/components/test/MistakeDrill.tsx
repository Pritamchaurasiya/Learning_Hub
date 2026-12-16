import { useState } from 'react'
import type { TestResult } from '../../services/testsAService'
import { MathRenderer } from '../MathRenderer'
import { Button } from '../ui/Button'

type ReviewQuestion = TestResult['question_results'][number]

export function canReview(q: ReviewQuestion) {
  return (
    q.is_correct === false &&
    q.selected_options?.length > 0 &&
    Boolean(q.options?.length && q.correct_options?.length) &&
    ['mcq', 'msq', 'multiple_select', 'true_false'].includes(q.question_type.toLowerCase())
  )
}

/** Self-check only. Never create an attempt or change the student's recorded grade. */
export function MistakeDrill({
  questions,
  onClose,
}: {
  questions: ReviewQuestion[]
  onClose: () => void
}) {
  const [index, setIndex] = useState(0)
  const [selection, setSelection] = useState<string[]>([])
  const [checked, setChecked] = useState(false)
  const q = questions[index]
  const correct = q.correct_options.map(o => o.id)
  const multiple = ['msq', 'multiple_select'].includes(q.question_type.toLowerCase())
  const matches = correct.length === selection.length && correct.every(id => selection.includes(id))
  const last = index === questions.length - 1
  return (
    <section className="mx-auto max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-8 space-y-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-bold text-lg">Mistake review</h1>
        <Button variant="outline" onClick={onClose}>
          Back to results
        </Button>
      </div>
      <p className="text-sm text-gray-500" aria-live="polite">
        Question {index + 1} of {questions.length} · Practice only. Your score stays the same.
      </p>
      <MathRenderer text={q.question_text} className="font-semibold text-lg" />
      <fieldset disabled={checked} className="space-y-2">
        <legend className="mb-2 text-sm">
          {multiple ? 'Select all that apply' : 'Select one answer'}
        </legend>
        {q.options?.map(option => (
          <label
            key={option.id}
            className="flex items-center gap-3 cursor-pointer rounded-xl border p-3 min-h-12 has-[:checked]:border-blue-500"
          >
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name="review"
              value={option.id}
              checked={selection.includes(option.id)}
              onChange={e =>
                setSelection(
                  !multiple
                    ? [option.id]
                    : e.target.checked
                      ? [...selection, option.id]
                      : selection.filter(id => id !== option.id)
                )
              }
            />
            <MathRenderer text={option.text} />
          </label>
        ))}
      </fieldset>
      {checked && (
        <div role="status" className="rounded-xl bg-slate-100 dark:bg-slate-800 p-4 space-y-2">
          <strong>{matches ? 'Correct' : 'Review the correct answer'}</strong>
          <MathRenderer text={q.correct_options.map(o => o.text).join(', ')} />
          {q.explanation && <MathRenderer text={q.explanation} />}
        </div>
      )}
      {checked ? (
        <Button
          onClick={() => {
            if (last) return onClose()
            setIndex(index + 1)
            setSelection([])
            setChecked(false)
          }}
        >
          {last ? 'Finish review' : 'Next question'}
        </Button>
      ) : (
        <Button disabled={!selection.length} onClick={() => setChecked(true)}>
          Check answer
        </Button>
      )}
    </section>
  )
}
