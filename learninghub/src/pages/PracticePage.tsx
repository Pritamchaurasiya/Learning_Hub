import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, RotateCcw, X } from 'lucide-react'
import { SEO } from '../components/SEO'

interface Question {
  topic: string
  prompt: string
  options: string[]
  answer: number
  explanation: string
}

const science: Question[] = [
  {
    topic: 'Physics · Motion',
    prompt:
      'A cyclist starts from rest and accelerates at 2 m/s² for 6 seconds. What is the final speed?',
    options: ['3 m/s', '12 m/s', '24 m/s', '36 m/s'],
    answer: 1,
    explanation: 'Use v = u + at. Starting from rest means u = 0, so v = 0 + 2 × 6 = 12 m/s.',
  },
  {
    topic: 'Mathematics · Calculus',
    prompt: 'If f(x) = x² + 3x, what is the slope of the curve at x = 2?',
    options: ['4', '5', '7', '10'],
    answer: 2,
    explanation: 'The derivative gives the slope. Here f′(x) = 2x + 3, so f′(2) = 4 + 3 = 7.',
  },
  {
    topic: 'Chemistry · Atomic structure',
    prompt:
      'A neutral atom has atomic number 11 and mass number 23. How many neutrons does it have?',
    options: ['12', '11', '23', '34'],
    answer: 0,
    explanation:
      'Mass number counts protons and neutrons together. Subtract the 11 protons from 23 to get 12 neutrons.',
  },
  {
    topic: 'Biology · Plant cells',
    prompt:
      'Which structure contains the pigments that capture light for photosynthesis in a leaf cell?',
    options: ['Nucleus', 'Vacuole', 'Cell wall', 'Chloroplast'],
    answer: 3,
    explanation:
      'Chloroplasts contain chlorophyll in their thylakoid membranes. These pigments absorb light energy.',
  },
  {
    topic: 'Mathematics · Probability',
    prompt:
      'Two fair coins are tossed independently. What is the probability of getting exactly one head?',
    options: ['1/4', '1/2', '3/4', '1'],
    answer: 1,
    explanation:
      'The four equally likely outcomes are HH, HT, TH and TT. Two of them have exactly one head, giving 2/4 = 1/2.',
  },
]

const engineering: Question[] = [
  {
    topic: 'Algorithms · Search',
    prompt: 'Which search algorithm repeatedly halves the search range in a sorted array?',
    options: ['Linear search', 'Depth-first search', 'Binary search', 'Breadth-first search'],
    answer: 2,
    explanation:
      'Binary search compares the target with the middle element and discards the half that cannot contain it.',
  },
  {
    topic: 'Data structures · Queues',
    prompt:
      'A queue receives A, then B, then C. Which item is removed by its first dequeue operation?',
    options: ['A', 'B', 'C', 'All three'],
    answer: 0,
    explanation: 'A queue is first in, first out. A arrived first, so it leaves first.',
  },
  {
    topic: 'JavaScript · Arrays',
    prompt: 'What does [2, 4, 6].map(n => n / 2) return?',
    options: ['6', '[2, 4, 6]', '[4, 8, 12]', '[1, 2, 3]'],
    answer: 3,
    explanation:
      'map creates a new array by applying the function to each item. Dividing 2, 4 and 6 by 2 gives 1, 2 and 3.',
  },
  {
    topic: 'Databases · SQL',
    prompt: 'Which SQL clause filters individual rows before grouping?',
    options: ['ORDER BY', 'WHERE', 'HAVING', 'LIMIT'],
    answer: 1,
    explanation: 'WHERE filters rows before GROUP BY. HAVING filters groups after aggregation.',
  },
  {
    topic: 'Algorithms · Complexity',
    prompt:
      'A loop visits each of n elements once and performs a constant amount of work per visit. What is its time complexity?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
    answer: 2,
    explanation:
      'Each element adds the same amount of work. Doubling the number of elements doubles the work, so the time grows linearly.',
  },
]

interface Attempt {
  index: number
  answers: number[]
}

function readAttempt(key: string, questions: Question[]): Attempt {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Attempt | null
    if (
      saved &&
      Array.isArray(saved.answers) &&
      saved.answers.length <= questions.length &&
      Number.isInteger(saved.index) &&
      saved.index >= 0 &&
      (saved.index === saved.answers.length || saved.index === saved.answers.length - 1) &&
      saved.answers.every(
        (item, i) =>
          Number.isInteger(item) && item >= 0 && item < (questions[i]?.options.length ?? 0)
      )
    )
      return saved
  } catch {
    // Storage can be unavailable in a private browsing session.
  }
  return { index: 0, answers: [] }
}

function PracticeSet({ isEngineering }: { isEngineering: boolean }) {
  const questions = isEngineering ? engineering : science
  const key = `lh-quick-practice-v1-${isEngineering ? 'engineering' : 'stem'}`
  const [{ answers, index }, setAttempt] = useState(() => readAttempt(key, questions))
  const [saved, setSaved] = useState(true)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousIndex = useRef(index)
  const current = questions[index]
  const choice = answers[index]
  const correct = answers.filter((answer, i) => answer === questions[i]?.answer).length
  const title = isEngineering ? 'Software engineering' : 'Competitive STEM'

  useEffect(() => {
    if (previousIndex.current !== index) heading.current?.focus({ preventScroll: true })
    previousIndex.current = index
  }, [index])

  function update(next: Attempt) {
    setAttempt(next)
    try {
      if (next.answers.length) localStorage.setItem(key, JSON.stringify(next))
      else localStorage.removeItem(key)
      setSaved(true)
    } catch {
      setSaved(false)
    }
  }

  function advance(next: number) {
    update({ index: next, answers: next === 0 ? [] : answers })
    window.scrollTo({ top: 0 })
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-50">
      <SEO
        title="Quick practice | LearningHub"
        description="Try a five-question practice set with instant explanations."
      />
      <div className="max-w-3xl mx-auto px-4 py-6 sm:px-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 text-slate-300 hover:text-white"
          >
            <ArrowLeft aria-hidden="true" size={17} /> LearningHub
          </Link>
          <span className="text-indigo-300 font-medium">Guest practice</span>
        </div>
        <nav
          aria-label="Practice track"
          className="mt-5 grid grid-cols-2 gap-2 rounded-2xl bg-slate-900 p-2 text-center text-sm font-semibold"
        >
          {['Competitive STEM', 'Software engineering'].map((label, i) => (
            <Link
              key={label}
              to={i ? '/practice?track=engineering' : '/practice'}
              aria-current={title === label ? 'page' : undefined}
              className={`flex min-h-12 items-center justify-center rounded-xl px-2 py-2 transition-colors ${title === label ? 'bg-indigo-500 text-white shadow-sm' : 'text-slate-200 hover:bg-slate-800'}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <section className="mt-5 rounded-3xl border border-slate-700 bg-slate-900 p-5 sm:p-8">
          <div className="flex justify-between gap-2 text-sm text-slate-300">
            <span>
              {current ? `Question ${index + 1} of ${questions.length}` : 'Practice complete'}
            </span>
            <span>{correct} correct</span>
          </div>
          {current ? (
            <div
              className="flex gap-1.5 w-full h-2 mt-3 mb-6"
              role="progressbar"
              aria-label="Questions answered"
              aria-valuenow={answers.length}
              aria-valuemin={0}
              aria-valuemax={questions.length}
            >
              {questions.map((question, i) => {
                const answered = answers[i]
                const segmentColor =
                  answered === undefined
                    ? 'bg-slate-800'
                    : answered === question.answer
                      ? 'bg-emerald-500'
                      : 'bg-rose-500'
                return (
                  <span
                    key={question.topic}
                    className={`h-full flex-1 rounded-full transition-colors ${segmentColor}`}
                  />
                )
              })}
            </div>
          ) : (
            <div
              className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-3 mb-6"
              role="progressbar"
              aria-label="Score accuracy"
              aria-valuenow={correct}
              aria-valuemin={0}
              aria-valuemax={questions.length}
            >
              <div
                className={`h-full rounded-full transition-all ${
                  correct / questions.length >= 0.8
                    ? 'bg-emerald-500'
                    : correct / questions.length >= 0.4
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                }`}
                style={{ width: `${Math.round((correct / questions.length) * 100)}%` }}
              />
            </div>
          )}
          {current ? (
            <>
              <p className="text-indigo-300 text-sm font-medium">{current.topic}</p>
              <h1
                ref={heading}
                tabIndex={-1}
                className="mt-2 text-xl sm:text-2xl font-semibold leading-snug outline-none"
              >
                {current.prompt}
              </h1>
              <div className="my-6 grid gap-3 sm:grid-cols-2">
                {current.options.map((option, i) => {
                  const isCorrect = choice !== undefined && i === current.answer
                  const isWrong = choice === i && !isCorrect
                  const color = isCorrect
                    ? 'border-emerald-400 bg-emerald-950 text-emerald-200'
                    : isWrong
                      ? 'border-rose-400 bg-rose-950 text-rose-200'
                      : 'border-slate-600 enabled:hover:border-indigo-400'
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={choice !== undefined}
                      onClick={() => update({ index, answers: [...answers, i] })}
                      className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-3 text-left ${color}`}
                    >
                      <span className="font-mono text-sm" aria-hidden="true">
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="flex-1">{option}</span>
                      {isCorrect && <Check size={18} aria-label="Correct answer" />}
                      {isWrong && <X size={18} aria-label="Incorrect answer" />}
                    </button>
                  )
                })}
              </div>
              <div role="status" aria-live="polite">
                {choice !== undefined && (
                  <div className="rounded-xl bg-slate-950 p-4 text-slate-200">
                    <strong
                      className={choice === current.answer ? 'text-emerald-300' : 'text-rose-300'}
                    >
                      {choice === current.answer
                        ? 'Correct!'
                        : `The correct answer is ${current.options[current.answer]}.`}
                    </strong>
                    <p className="mt-1 text-sm leading-relaxed">{current.explanation}</p>
                  </div>
                )}
              </div>
              {choice !== undefined && (
                <button
                  onClick={() => advance(index + 1)}
                  className="mt-5 inline-flex w-full sm:w-auto min-h-12 items-center justify-center rounded-xl bg-indigo-500 px-5 font-semibold text-white hover:bg-indigo-400 transition-colors"
                >
                  {index + 1 === questions.length ? 'See results' : 'Next question'}{' '}
                  <ArrowRight className="ml-2" size={18} aria-hidden="true" />
                </button>
              )}
            </>
          ) : (
            <>
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
                You scored {correct} out of {questions.length}
              </h1>
              <button
                className="mt-5 flex min-h-12 items-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 px-5 font-semibold text-white transition-colors"
                onClick={() => {
                  advance(0)
                }}
              >
                <RotateCcw size={16} aria-hidden="true" /> Try again
              </button>
              <h2 className="mt-8 mb-4 text-lg font-semibold">Review your answers</h2>
              {questions.map((question, i) => (
                <details key={question.topic} className="border-t border-slate-700 py-3">
                  <summary className="cursor-pointer py-1">
                    {question.topic} · {answers[i] === question.answer ? 'Correct' : 'Incorrect'}
                  </summary>
                  <p className="mt-3 text-slate-200">{question.prompt}</p>
                  <p className="my-2 text-sm text-slate-300">
                    You chose {question.options[answers[i]]}. The answer is{' '}
                    {question.options[question.answer]}.
                  </p>
                  <p className="text-sm text-indigo-300">{question.explanation}</p>
                </details>
              ))}
            </>
          )}
        </section>
        <p className="mt-4 text-center text-sm text-slate-400">
          {saved
            ? 'Answers stay in this browser. No account needed.'
            : 'Browser storage is unavailable. Keep this tab open to continue.'}
        </p>
      </div>
    </main>
  )
}

export default function PracticePage() {
  const [params] = useSearchParams()
  const isEngineering = params.get('track') === 'engineering'
  return <PracticeSet key={String(isEngineering)} isEngineering={isEngineering} />
}
