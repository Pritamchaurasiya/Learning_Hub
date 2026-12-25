import {
  usesStudio,
  askChapter,
  questionSource,
  tutorLanguages,
  TutorLimit,
  type TutorLanguage,
} from '../../services/ebookTutor'
import { useMemo, useState, useRef, useEffect } from 'react'
import { bookPassages, findPassages } from '../../utils/bookPassages'
import { useMutation } from '@tanstack/react-query'
import { Layers, Sparkles, MessageCircle, BookOpen } from 'lucide-react'
import type { EbookChapter } from '../../types/ebook'
import type { chapterStudy } from '../../utils/chapterStudy'
import { ebookService } from '../../services/ebookService'
import { Modal } from '../ui/Modal'

interface Props {
  isOpen: boolean
  onClose: () => void
  chapter: EbookChapter
  study: ReturnType<typeof chapterStudy>
  language: TutorLanguage
  onLanguageChange: (value: TutorLanguage) => void
  onJump: (block: number) => void
  onOpenFlashcards: () => void
}

const tabButton =
  'flex min-h-11 items-center justify-center gap-1 rounded-xl px-2 py-2 text-sm font-semibold transition-colors hover:bg-indigo-100 dark:hover:bg-indigo-900 aria-pressed:bg-indigo-600 aria-pressed:text-white'
const primary =
  'flex w-full min-h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 p-2.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60'

export function EbookAIStudyTools({
  isOpen,
  onClose,
  chapter,
  study,
  onOpenFlashcards,
  onJump,
  language,
  onLanguageChange,
}: Props) {
  const [tab, setTab] = useState('Summary')
  const [question, setQuestion] = useState('')
  const [inputError, setInputError] = useState('')
  const [request, setRequest] = useState<{ question: string; source: string; block?: number }>()
  const controller = useRef<AbortController>()
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (!isOpen) controller.current?.abort()
  }, [isOpen])
  const passages = useMemo(() => (tab === 'Ask' ? bookPassages([chapter]) : []), [tab, chapter])
  const answer = useMutation({
    networkMode: 'always',
    retry: false,
    mutationFn: (input: { question: string; source: string; signal: AbortSignal }) =>
      askChapter(input.question, input.source, language, input.signal),
  })
  function submitQuestion() {
    const q = question.trim()
    if (!q || answer.isPending || (answer.isSuccess && q === request?.question)) return
    const matches = findPassages(passages, q, 4)
    const raw = matches.map(p => `${p.section} — ${p.text}`).join('\n') || chapter.contentMarkdown
    let source: string
    try {
      source = questionSource(raw, q)
    } catch {
      setInputError('Please shorten the question or remove unusual characters.')
      return
    }
    setRequest({ question: q, source, block: matches[0]?.index })
    answer.reset()
    if (usesStudio() && navigator.onLine !== false) {
      controller.current = new AbortController()
      answer.mutate({ question: q, source, signal: controller.current.signal })
    }
  }
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [graded, setGraded] = useState(false)
  const ai = useMutation({
    // A request may already count against the daily tutor allowance.
    retry: false,
    networkMode: 'always',
    mutationFn: () =>
      ebookService.summarizeChapterAI(chapter.title, chapter.contentMarkdown, language),
  })
  const summary = ai.data ?? study
  const { quiz, definitions } = study
  const score = quiz.filter((q, i) => q.correct === answers[i]).length
  if (!isOpen) return null
  return (
    <Modal
      className="max-h-[92dvh] [&>div]:px-4 sm:[&>div]:px-6 [&_#modal-description]:line-clamp-2"
      title="Chapter study"
      description={chapter.title}
      size="xl"
      isOpen
      onClose={onClose}
    >
      <div className="space-y-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
        <div
          role="group"
          aria-label="Study tools"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800 sm:grid-cols-4"
        >
          <button
            aria-pressed={tab === 'Ask'}
            onClick={() => setTab('Ask')}
            className={`${tabButton} col-span-full`}
          >
            <MessageCircle size={16} /> Ask this chapter
          </button>
          {['Summary', 'Glossary', 'Quiz'].map(name => (
            <button
              className={tabButton}
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
          <button
            className={`${tabButton} disabled:opacity-50`}
            disabled={!study.cards.length}
            onClick={() => {
              onClose()
              onOpenFlashcards()
            }}
          >
            <Layers size={15} />
            Cards
          </button>
        </div>
        {(tab === 'Summary' || tab === 'Ask') && usesStudio() && (
          <label className="flex flex-wrap items-center justify-between gap-2 font-medium">
            AI language
            <select
              aria-label="AI language"
              value={language}
              className="min-h-11 rounded-xl border border-slate-300 bg-transparent px-3 dark:bg-slate-900"
              disabled={ai.isPending || answer.isPending}
              onChange={e => {
                const next = tutorLanguages.find(language => language === e.target.value)
                if (next) {
                  ai.reset()
                  answer.reset()
                  setRequest(undefined)
                  onLanguageChange(next)
                }
              }}
            >
              {tutorLanguages.map(value => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
        {tab === 'Ask' && (
          <>
            <form
              onSubmit={event => {
                event.preventDefault()
                submitQuestion()
              }}
              className="space-y-2"
              data-sentry-block=""
            >
              <label className="block font-semibold">
                Your question
                <textarea
                  rows={2}
                  maxLength={360}
                  disabled={answer.isPending}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-transparent p-3 text-base font-normal dark:border-slate-600"
                  value={question}
                  aria-invalid={!!inputError}
                  onChange={e => {
                    setInputError('')
                    setQuestion(e.target.value)
                  }}
                  placeholder="Ask about a term or example…"
                />
              </label>
              {inputError && <p role="alert">{inputError}</p>}
              <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                {usesStudio() && navigator.onLine !== false
                  ? 'Your question and selected passages use your AI allowance. Leave out personal information.'
                  : 'Look up matching passages on this device.'}
              </p>
              <button
                type="submit"
                disabled={
                  !question.trim() ||
                  answer.isPending ||
                  (answer.isSuccess && question.trim() === request?.question)
                }
                className={primary}
              >
                <Sparkles size={16} />
                {answer.isPending
                  ? 'Reading passages…'
                  : !usesStudio() || navigator.onLine === false
                    ? 'Find passages'
                    : answer.isError && question.trim() === request?.question
                      ? 'Retry question'
                      : 'Ask AI'}
              </button>
            </form>
            {request && (
              <div className="space-y-3" data-sentry-block="">
                <div role="status">
                  {answer.isError && (
                    <p>
                      {answer.error instanceof TutorLimit
                        ? answer.error.message
                        : 'AI is unavailable. Read the excerpts below or retry.'}
                    </p>
                  )}
                  {answer.data && (
                    <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950 p-3">
                      <h3 className="font-bold text-indigo-800 dark:text-indigo-200">
                        AI answer · {language}
                      </h3>
                      <p className="mt-2 whitespace-pre-wrap">
                        {answer.data
                          .split(/(\*\*[^*]+\*\*)/g)
                          .map((part, i) =>
                            i % 2 ? <strong key={i}>{part.slice(2, -2)}</strong> : part
                          )}
                      </p>
                    </div>
                  )}
                </div>
                <section className="rounded-xl border p-3 dark:border-slate-700">
                  <h3 className="text-xs font-bold text-teal-800 dark:text-teal-300">
                    {request.block === undefined
                      ? 'Chapter excerpts · No keyword match'
                      : 'Matching passages'}
                  </h3>
                  <p className="mt-2 font-semibold">{request.question}</p>
                  <blockquote className="mt-2 border-l-2 border-teal-500 pl-3">
                    {request.source}
                  </blockquote>
                  {request.block !== undefined && (
                    <button
                      onClick={() => onJump(request.block!)}
                      className="mt-2 inline-flex items-center gap-2 min-h-11 font-semibold text-indigo-700 dark:text-indigo-300"
                    >
                      <BookOpen size={16} /> Read in chapter
                    </button>
                  )}
                </section>
              </div>
            )}
          </>
        )}
        {tab === 'Summary' && (
          <>
            <div className="rounded-2xl bg-indigo-50 p-4 dark:bg-indigo-950">
              <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-200">
                {ai.data ? 'AI summary of chapter excerpts' : 'From this chapter'}
              </h3>
              <p>{summary.summary}</p>
            </div>
            {summary.keyTakeaways.length > 0 && (
              <ul className="list-disc space-y-2 pl-5 marker:text-indigo-500">
                {summary.keyTakeaways.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
            {ai.isError && (
              <p role="status">
                {ai.error instanceof TutorLimit
                  ? ai.error.message
                  : 'AI is unavailable. You can still study the chapter extracts.'}
              </p>
            )}
            {usesStudio() && !ai.data && (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Uses your daily AI allowance. Only book excerpts are sent to the tutor.
              </p>
            )}
            {!ai.data && (
              <button onClick={() => ai.mutate()} className={primary} disabled={ai.isPending}>
                <Sparkles size={17} />
                {ai.isPending
                  ? 'Preparing summary…'
                  : ai.isError
                    ? 'Retry AI summary'
                    : 'Generate AI summary'}
              </button>
            )}
          </>
        )}
        {tab === 'Glossary' && (
          <dl className="space-y-3">
            {definitions.length === 0 && <div>No defined terms in this chapter.</div>}
            {definitions.map(entry => (
              <div key={entry.term}>
                <dt className="font-bold text-indigo-700 dark:text-indigo-300">{entry.term}</dt>
                <dd>{entry.definition}</dd>
              </div>
            ))}
          </dl>
        )}
        {tab === 'Quiz' &&
          (!quiz.length ? (
            <p>This chapter needs at least two distinct definitions for a matching quiz.</p>
          ) : (
            <>
              <p>Match each description to the term used in this chapter.</p>
              {quiz.map((question, i) => (
                <fieldset key={question.correct} className="min-w-0 space-y-1.5">
                  <legend className="mb-2 font-semibold">
                    {i + 1}. {question.question}
                  </legend>
                  {question.options.map(option => (
                    <label
                      key={option}
                      className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 ${answers[i] === option ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950' : 'border-slate-200 dark:border-slate-700'}`}
                    >
                      <input
                        className="!min-h-4 !min-w-4 accent-indigo-600"
                        type="radio"
                        name={`term-${i}`}
                        disabled={graded}
                        checked={answers[i] === option}
                        onChange={() => setAnswers(old => ({ ...old, [i]: option }))}
                      />
                      {option}
                    </label>
                  ))}
                  {graded && (
                    <p className="font-semibold">
                      {answers[i] === question.correct ? 'Correct' : `Answer · ${question.correct}`}
                    </p>
                  )}
                </fieldset>
              ))}
              {graded && (
                <p role="status" className="font-bold">
                  {score} of {quiz.length} correct
                </p>
              )}
              <button
                className={primary}
                disabled={Object.keys(answers).length < quiz.length}
                onClick={() => {
                  if (graded) setAnswers({})
                  setGraded(!graded)
                }}
              >
                {graded ? 'Try again' : 'Check answers'}
              </button>
            </>
          ))}
      </div>
    </Modal>
  )
}
