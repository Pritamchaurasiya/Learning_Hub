import {
  usesStudio,
  tutorLanguages,
  TutorLimit,
  type TutorLanguage,
} from '../../services/ebookTutor'
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Layers, Sparkles } from 'lucide-react'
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
  language,
  onLanguageChange,
}: Props) {
  const [tab, setTab] = useState('Summary')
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
    <Modal title="Chapter study" description={chapter.title} size="xl" isOpen onClose={onClose}>
      <div className="space-y-4 text-sm leading-relaxed [overflow-wrap:anywhere]">
        <div
          role="group"
          aria-label="Study tools"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800 sm:grid-cols-4"
        >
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
        {tab === 'Summary' && (
          <>
            {usesStudio() && (
              <label className="flex flex-wrap items-center justify-between gap-2 font-medium">
                AI language
                <select
                  aria-label="AI language"
                  value={language}
                  className="min-h-11 rounded-xl border border-slate-300 bg-transparent px-3 dark:bg-slate-900"
                  disabled={ai.isPending}
                  onChange={e => {
                    const next = tutorLanguages.find(language => language === e.target.value)
                    if (next) {
                      ai.reset()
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
