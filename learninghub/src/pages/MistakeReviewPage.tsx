import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, RotateCcw } from 'lucide-react'
import { useStore } from '../stores/useStore'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { fetchApi } from '../utils/api'
import { MathRenderer } from '../components/MathRenderer'
import { SEO } from '../components/SEO'

type Card = {
  id: string
  revision: number
  questionId: string
  title: string
  text: string
  type: 'MCQ' | 'MSQ'
  options: { id: string; text: string }[]
}
type Feedback = {
  correct: boolean
  answers: string[]
  explanation: string | null
  dueAt: string | null
}
const action =
  'inline-flex items-center justify-center min-h-12 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold px-5 py-3 disabled:opacity-50'
const link =
  'inline-flex min-h-11 items-center gap-2 font-semibold text-indigo-700 underline underline-offset-4 dark:text-indigo-300'

function ReviewSet({ userId, focus }: { userId: string; focus?: string }) {
  const client = useQueryClient()
  const [index, setIndex] = useState(0)
  const [selected, setSelected] = useState<string[]>([])
  const [right, setRight] = useState(0)
  const title = useRef<HTMLHeadingElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['mistake-review', userId, focus],
    queryFn: async ({ signal }) => {
      const query = focus ? `?examId=${encodeURIComponent(focus)}` : ''
      return (
        await fetchApi<{ data: Card[] }>(`/study/review${query}`, { signal, bypassCache: true })
      ).data
    },
    // Freeze a set while the student answers. Do not reorder it on reconnect.
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnReconnect: false,
    networkMode: 'always',
  })
  const card = data?.[index]
  const submit = useMutation({
    mutationFn: async (current: Card) => {
      const { id, questionId, revision } = current
      return (
        await fetchApi<{ data: Feedback }>('/study/review', {
          method: 'POST',
          body: JSON.stringify({ id, questionId, revision, selected }),
        })
      ).data
    },
    retry: false,
    networkMode: 'always',
    onSuccess: () => void client.invalidateQueries({ queryKey: ['study-today', userId] }),
  })
  const result = submit.data
  useEffect(() => {
    if (result) feedback.current?.focus()
    else if (index > 0) title.current?.focus()
  }, [index, result])

  const reload = () => {
    setIndex(0)
    setRight(0)
    setSelected([])
    submit.reset()
    void refetch()
  }
  if (isLoading || isFetching) return <p role="status">Finding questions due for review…</p>
  if (isError || !data)
    return (
      <div role="alert">
        Could not load your review.{' '}
        <button className={link} onClick={reload}>
          Try again
        </button>
      </div>
    )
  if (!card)
    return (
      <div className="space-y-4">
        <CheckCircle2 className="text-teal-600" size={36} aria-hidden="true" />
        <h2 ref={title} tabIndex={-1} className="text-xl font-bold">
          {index ? `${right} of ${index} correct` : 'Nothing due right now'}
        </h2>
        <p>
          {index
            ? 'Your review schedule is saved. Your test marks have not changed.'
            : 'Missed multiple-choice questions from finished tests appear here when they are due.'}
        </p>
        <div className="flex flex-wrap gap-4">
          {index === 5 && (
            <button className={action} onClick={reload}>
              Check for more
            </button>
          )}
          <Link to="/dashboard" className={link}>
            See study plan
          </Link>
          <Link to="/tests-a" className={link}>
            Browse Tests A+
          </Link>
        </div>
      </div>
    )
  const multiple = card.type === 'MSQ'
  return (
    <form
      className="space-y-3 sm:space-y-5"
      onSubmit={event => {
        event.preventDefault()
        if (!result && !submit.isPending && selected.length) submit.mutate(card)
      }}
    >
      <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
        <span>{card.title}</span>
        <span>
          Question {index + 1} of {data.length}
        </span>
      </div>
      <progress
        className="block h-2 w-full accent-indigo-600"
        aria-label="Questions checked"
        value={index + Number(Boolean(result))}
        max={data.length}
      />
      <h2
        ref={title}
        tabIndex={-1}
        className="scroll-mt-24 text-lg font-bold leading-snug sm:text-xl"
      >
        <MathRenderer text={card.text} inline />
      </h2>
      <fieldset disabled={Boolean(result) || submit.isPending} className="min-w-0 space-y-2">
        <legend className="mb-2 text-sm">
          {multiple ? 'Select all correct answers' : 'Select one answer'}
        </legend>
        {card.options.map(o => (
          <label
            key={o.id}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-slate-300 p-3 focus-within:ring-2 focus-within:ring-indigo-500 has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 dark:border-slate-600 dark:has-[:checked]:bg-indigo-950"
          >
            <input
              className="size-5 shrink-0 accent-indigo-600"
              type={multiple ? 'checkbox' : 'radio'}
              name="choice"
              checked={selected.includes(o.id)}
              onChange={e => {
                const checked = e.target.checked
                setSelected(prev =>
                  !multiple ? [o.id] : checked ? [...prev, o.id] : prev.filter(id => id !== o.id)
                )
              }}
            />
            <MathRenderer text={o.text} inline className="min-w-0" />
          </label>
        ))}
      </fieldset>
      {submit.isError && (
        <p role="alert">
          Could not confirm this answer. Check your connection or{' '}
          <button type="button" className={link} onClick={reload}>
            refresh the set
          </button>{' '}
          if it changed.
        </p>
      )}
      {result ? (
        <>
          <div
            ref={feedback}
            tabIndex={-1}
            role="status"
            className="scroll-mt-24 space-y-2 rounded-2xl bg-slate-100 p-4 dark:bg-slate-800"
          >
            <strong>{result.correct ? 'Correct!' : 'Review the answer'}</strong>
            <MathRenderer text={result.answers.join(', ')} />
            {result.explanation && <MathRenderer text={result.explanation} />}
            <Link
              className={link}
              to="/ai-tutor"
              state={{
                initialPrompt: `Help me understand this completed review question. ${card.text.slice(0, 3500)}\nI chose ${card.options
                  .filter(o => selected.includes(o.id))
                  .map(o => o.text)
                  .join(', ')
                  .slice(
                    0,
                    1500
                  )}. The answer was ${result.answers.join(', ').slice(0, 1500)}. Walk me through the reasoning, then give me a similar question.`,
              }}
            >
              Ask the tutor about this answer
            </Link>
            <p className="flex items-center gap-2 text-sm">
              <RotateCcw size={16} />
              {result.dueAt
                ? `Next review · ${new Date(result.dueAt).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}`
                : 'Review complete for this question.'}
            </p>
          </div>
          <button
            key="next"
            type="button"
            className={action}
            onClick={() => {
              setRight(n => n + Number(result.correct))
              setSelected([])
              submit.reset()
              setIndex(n => n + 1)
            }}
          >
            {index + 1 === data.length ? 'Finish review' : 'Next question'}
          </button>
        </>
      ) : (
        <button
          key="check"
          className={action}
          type="submit"
          disabled={!selected.length || submit.isPending}
        >
          {submit.isPending ? 'Checking…' : 'Check answer'}
        </button>
      )}
    </form>
  )
}

export default function MistakeReviewPage() {
  const userId = useStore(s => s.auth.user?.id)
  const exam = useLearningContextStore(s => s.activeExam)
  return (
    <div className="mx-auto w-full min-w-0 max-w-2xl space-y-2 px-3 pt-1 pb-24 sm:space-y-4 text-slate-950 [overflow-wrap:anywhere] dark:text-white sm:py-8">
      <SEO title="Mistake review | LearningHub" />
      <Link className={link} to="/dashboard">
        <ArrowLeft size={18} /> Dashboard
      </Link>
      <h1 className="text-2xl font-bold sm:text-3xl">Mistake review</h1>
      <p className="text-sm">{exam?.name ?? 'All paths'} · Your test score stays the same.</p>
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-7">
        {userId && (
          <ReviewSet key={JSON.stringify([userId, exam?.id])} userId={userId} focus={exam?.id} />
        )}
      </section>
    </div>
  )
}
