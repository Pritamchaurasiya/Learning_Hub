import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Search,
  ChevronDown,
  Languages,
  Copy,
  Check,
  BookOpen,
  ArrowRight,
  HelpCircle,
  Code2,
} from 'lucide-react'
import { SEO } from '../components/SEO'
import { PublicHeader } from '../components/landing/PublicHeader'
import { PublicFooter } from '../components/landing/PublicFooter'
import {
  STUDENT_QUESTIONS,
  GSC_REGEX_PATTERNS,
  type ContentLanguage,
  type QuestionCategory,
} from '../data/seoContentData'
import { getBreadcrumbSchema, getFAQSchema } from '../utils/seoSchemas'

const CATEGORY_LABELS: Array<{ id: 'all' | QuestionCategory; labelEn: string; labelHi: string }> = [
  { id: 'all', labelEn: 'All Questions (31)', labelHi: 'Sabhi Sawaal (31)' },
  { id: 'coding-ai', labelEn: 'Coding, Python & AI', labelHi: 'Coding, Python & AI' },
  { id: 'exams-tests', labelEn: 'JEE / NEET & Tests A+', labelHi: 'Exams & Tests A+' },
  { id: 'seo-design-career', labelEn: 'SEO, Design & Career', labelHi: 'SEO, Design & Career' },
  { id: 'platform-pricing', labelEn: 'Fees & Certificates', labelHi: 'Fees & Certificates' },
]

export default function FaqPage() {
  const [lang, setLang] = useState<ContentLanguage>('en')
  const [search, setSearch] = useState('')
  const [activeCategory, setActiveCategory] = useState<'all' | QuestionCategory>('all')
  const [openId, setOpenId] = useState<number | null>(1)
  const [copiedKey, setCopiedKey] = useState<'universal' | 'hinglish' | null>(null)

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase()
    return STUDENT_QUESTIONS.filter(item => {
      const catMatch = activeCategory === 'all' || item.category === activeCategory
      if (!catMatch) return false
      if (!q) return true
      return (
        item.questionEn.toLowerCase().includes(q) ||
        item.questionHi.toLowerCase().includes(q) ||
        item.shortAnswerEn.toLowerCase().includes(q) ||
        item.shortAnswerHi.toLowerCase().includes(q)
      )
    })
  }, [activeCategory, search])

  const faqSchema = useMemo(
    () => [
      getBreadcrumbSchema([
        { name: 'Home', url: '/' },
        { name: 'Student FAQ (Hindi & English)', url: '/faq' },
      ]),
      getFAQSchema(
        STUDENT_QUESTIONS.map(q => ({
          question: q.questionEn,
          answer: q.shortAnswerEn,
        }))
      ),
    ],
    []
  )

  const handleCopyRegex = async (key: 'universal' | 'hinglish', value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey(null), 2000)
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      <SEO
        title="30 Real Student Questions Answered in Hindi & English | LearningHub FAQ"
        description="Honest answers for beginners learning Python, Web Dev, SEO, AI & Design in Hindi and English, plus JEE/NEET PYQs, course fees, and verified certificates."
        keywords="LearningHub FAQ, online course questions Hindi English, how to learn coding from scratch, Python 30 days FAQ, Tests A+ simulator FAQ"
        jsonLd={faqSchema}
      />

      <PublicHeader />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <header className="mb-10 border-b border-slate-800 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-medium text-amber-400">
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              Bilingual Student Knowledge Hub
            </span>

            <button
              type="button"
              onClick={() => setLang(prev => (prev === 'en' ? 'hi' : 'en'))}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-xs font-semibold text-slate-200 transition-colors"
              aria-label="Switch FAQ Language"
            >
              <Languages className="w-4 h-4 text-amber-400" aria-hidden="true" />
              {lang === 'en' ? 'Read in Hinglish / हिंदी' : 'Switch to English'}
            </button>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
            {lang === 'en'
              ? 'Frequently Asked Questions About Coding, AI, SEO & Competitive Exams'
              : 'Coding, AI, SEO, Courses Aur Competitive Exams Ke 30+ Real Sawaal'}
          </h1>

          <p className="mt-4 text-base sm:text-lg text-slate-300 max-w-3xl leading-relaxed">
            {lang === 'en'
              ? 'Clear, practical answers written the way students and working professionals actually ask before picking a learning track or exam simulator.'
              : 'Har course, roadmap, fee, certificate aur exam tool ke seedhe jawab—bina kisi hype ya marketing confusion ke.'}
          </p>
        </header>

        {/* Search & Category Filter */}
        <section aria-label="Filter student questions" className="mb-10 space-y-4">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={
                lang === 'en'
                  ? 'Search questions (e.g., Python, SEO in Hindi, fees, certificate, JEE)...'
                  : 'Sawaal search karein (jaise Python, SEO, fees, degree, JEE)...'
              }
              className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORY_LABELS.map(cat => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-amber-400 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {lang === 'en' ? cat.labelEn : cat.labelHi}
              </button>
            ))}
          </div>
        </section>

        {/* Questions Accordion */}
        <section className="space-y-3 mb-14" aria-label="Questions and direct answers">
          {filteredQuestions.map(item => {
            const isOpen = openId === item.id
            const questionText = lang === 'en' ? item.questionEn : item.questionHi
            const answerText = lang === 'en' ? item.shortAnswerEn : item.shortAnswerHi

            return (
              <article
                key={item.id}
                id={item.slug}
                className="bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden"
              >
                <h2>
                  <button
                    type="button"
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    aria-expanded={isOpen}
                    className="w-full px-5 py-4 flex items-center justify-between text-left gap-4 hover:bg-slate-900 transition-colors"
                  >
                    <span className="text-sm sm:text-base font-semibold text-white">
                      <span className="text-amber-400 font-mono mr-2">#{item.id}</span>
                      {questionText}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 flex-shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-amber-400' : ''
                      }`}
                    />
                  </button>
                </h2>

                {isOpen && (
                  <div className="px-5 pb-5 pt-2 border-t border-slate-800/80 text-sm text-slate-300 leading-relaxed space-y-3">
                    <p>{answerText}</p>
                    <div className="flex flex-wrap gap-3 pt-1">
                      {item.relatedCourseSlug && (
                        <Link
                          to={`/courses/${item.relatedCourseSlug}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-400 hover:text-amber-300"
                        >
                          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                          Explore Related Course
                        </Link>
                      )}
                      {item.relatedBlogSlug && (
                        <Link
                          to={`/blog/${item.relatedBlogSlug}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
                        >
                          Read Step-by-Step Guide
                          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </div>
                )}
              </article>
            )
          })}

          {filteredQuestions.length === 0 && (
            <div className="p-8 text-center bg-slate-900/60 border border-slate-800 rounded-xl text-sm text-slate-400">
              No matching questions found. Try clearing the search filter or browse our{' '}
              <Link to="/courses" className="text-amber-400 underline">
                Courses Directory
              </Link>
              .
            </div>
          )}
        </section>

        {/* Part 2 SEO Toolkit Helper — GSC Question Regex Reference */}
        <section className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-400 mb-2">
              <Code2 className="w-4 h-4" aria-hidden="true" />
              Google Search Console Regex Kit
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              How can creators find real English & Hinglish questions in Search Console?
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              In Google Search Console, open{' '}
              <span className="font-mono text-slate-200">
                Performance &rarr; + Add filter &rarr; Query &rarr; Custom (regex) &rarr; Matches
                regex
              </span>{' '}
              and paste either filter below to uncover high-intent student questions.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Universal Question Regex
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyRegex('universal', GSC_REGEX_PATTERNS.universal)}
                  className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300"
                >
                  {copiedKey === 'universal' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-400 overflow-x-auto whitespace-pre-wrap break-all">
                {GSC_REGEX_PATTERNS.universal}
              </pre>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Hindi + English (Hinglish) Regex
                </span>
                <button
                  type="button"
                  onClick={() => handleCopyRegex('hinglish', GSC_REGEX_PATTERNS.hinglish)}
                  className="inline-flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300"
                >
                  {copiedKey === 'hinglish' ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" /> Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="text-[11px] font-mono text-slate-400 overflow-x-auto whitespace-pre-wrap break-all">
                {GSC_REGEX_PATTERNS.hinglish}
              </pre>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}

