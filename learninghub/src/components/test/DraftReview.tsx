import { useEffect, useRef } from 'react'
import { GitMerge } from 'lucide-react'
import type { UnifiedTestState } from '../../stores/types'
import { useStore } from '../../stores/useStore'
import { resolveAnswer } from '../../utils/attemptDraft'

export function DraftReview({ test }: { test: UnifiedTestState }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = test.conflicts?.[0]
  const index = test.questions.findIndex(q => q.id === id)
  const question = test.questions[index]
  useEffect(() => {
    const element = dialog.current
    if (!element) return
    element.showModal()
    return () => element.close()
  }, [id])

  if (!id || !question) return null
  const labels = new Map(question.options?.map(o => [o.id, o.text]))
  const describe = (value?: string | string[]) =>
    (Array.isArray(value) ? value : [value ?? ''])
      .map(item => labels.get(item) ?? item)
      .join(', ') || 'No answer'
  const choose = (local: boolean) => {
    useStore.setState(state =>
      state.test.attempt?.attemptId === test.attempt?.attemptId
        ? { test: resolveAnswer(state.test, id, local) }
        : state
    )
  }

  return (
    <dialog
      ref={dialog}
      onKeyDown={event => event.stopPropagation()}
      aria-labelledby="draft-title"
      onCancel={event => event.preventDefault()}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-auto rounded-2xl bg-white p-5 text-slate-950 shadow-xl backdrop:bg-slate-950/55 dark:bg-slate-900 dark:text-white sm:p-7"
    >
      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
        <GitMerge size={18} aria-hidden="true" /> Question {index + 1} · {test.conflicts?.length} to
        review
      </div>
      <h2 id="draft-title" className="mt-3 text-xl font-bold">
        Which answer should we keep?
      </h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
        A different answer was saved in another tab or device. Saving is paused until you choose.
        {test.testInfo?.timeLimit ? ' The timer is still running.' : ''}
      </p>
      <p className="my-4 whitespace-pre-wrap [overflow-wrap:anywhere] font-medium">
        {question.text}
      </p>
      <div className="grid gap-3">
        {[true, false].map(local => (
          <button
            type="button"
            key={String(local)}
            onClick={() => choose(local)}
            className="rounded-xl border border-slate-300 p-4 text-left hover:border-indigo-500 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 motion-safe:transition-colors dark:border-slate-600 dark:hover:bg-slate-800"
          >
            <span className="block text-sm font-bold text-indigo-700 dark:text-indigo-300">
              {local ? 'Keep my answer' : 'Use saved answer'}
            </span>
            <span className="mt-1 block whitespace-pre-wrap [overflow-wrap:anywhere]">
              {describe(local ? test.pendingAnswers?.[id] : test.savedAnswers?.[id])}
            </span>
          </button>
        ))}
      </div>
    </dialog>
  )
}
