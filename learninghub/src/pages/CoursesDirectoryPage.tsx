import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  BookOpen,
  Clock,
  Award,
  Languages,
  ArrowRight,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react'
import { SEO } from '../components/SEO'
import { PublicHeader } from '../components/landing/PublicHeader'
import { PublicFooter } from '../components/landing/PublicFooter'
import { PUBLIC_COURSES, type ContentLanguage } from '../data/seoContentData'
import { getBreadcrumbSchema, getCourseSchema, getFAQSchema } from '../utils/seoSchemas'

export default function CoursesDirectoryPage() {
  const { slug } = useParams<{ slug?: string }>()
  const [lang, setLang] = useState<ContentLanguage>('en')
  const [categoryFilter, setCategoryFilter] = useState<string>('All')

  const activeCourse = useMemo(
    () => (slug ? PUBLIC_COURSES.find(c => c.slug === slug) : undefined),
    [slug]
  )

  const filteredCourses = useMemo(() => {
    if (categoryFilter === 'All') return PUBLIC_COURSES
    return PUBLIC_COURSES.filter(c => c.category === categoryFilter)
  }, [categoryFilter])

  // Single Course Landing Page (/courses/:slug)
  if (activeCourse) {
    const schemaList = [
      getBreadcrumbSchema([
        { name: 'Home', url: '/' },
        { name: 'Courses', url: '/courses' },
        { name: activeCourse.h1Heading, url: `/courses/${activeCourse.slug}` },
      ]),
      getCourseSchema({
        title: activeCourse.h1Heading,
        description: activeCourse.summaryEn,
        slug: activeCourse.slug,
        price: 0,
        currency: 'INR',
      }),
      getFAQSchema(activeCourse.faqs),
    ]

    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
        <SEO
          title={activeCourse.seoTitle}
          description={activeCourse.summaryEn}
          canonical={`https://learninghub.app/courses/${activeCourse.slug}`}
          jsonLd={schemaList}
        />

        <PublicHeader />

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <Link
              to="/courses"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              All Courses & Tracks
            </Link>

            <button
              type="button"
              onClick={() => setLang(prev => (prev === 'en' ? 'hi' : 'en'))}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-xs font-semibold text-slate-200 transition-colors"
            >
              <Languages className="w-4 h-4 text-amber-400" aria-hidden="true" />
              {lang === 'en' ? 'Switch to Hinglish / हिंदी' : 'Switch to English'}
            </button>
          </div>

          <header className="mb-10 border-b border-slate-800 pb-8">
            <span className="inline-block px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-xs font-semibold text-amber-300 mb-4">
              {activeCourse.category} • {activeCourse.languagesLabel}
            </span>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
              {lang === 'en' ? activeCourse.h1Heading : activeCourse.h1HeadingHi}
            </h1>

            <p className="mt-4 text-base sm:text-lg text-slate-300 leading-relaxed max-w-3xl">
              {lang === 'en' ? activeCourse.summaryEn : activeCourse.summaryHi}
            </p>

            <div className="mt-6 flex flex-wrap gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                <Clock className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" />
                {activeCourse.durationLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                <BookOpen className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                Level: {activeCourse.levelLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-800">
                <Award className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                {activeCourse.certificateName}
              </span>
            </div>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/auth?mode=signup"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition-colors"
              >
                Start Free Track
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to={activeCourse.targetRoute}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm transition-colors"
              >
                Open Practice Workspace
              </Link>
            </div>
          </header>

          {/* Structured Modules */}
          <section className="mb-12">
            <h2 className="text-2xl font-bold text-white mb-5">
              {lang === 'en'
                ? 'What curriculum modules are covered step by step?'
                : 'Is track me step-by-step kya topics cover honge?'}
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {activeCourse.modules.map(mod => (
                <div
                  key={mod}
                  className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 flex items-start gap-3"
                >
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="text-sm text-slate-200">{mod}</span>
                </div>
              ))}
            </div>
          </section>

          {/* Customer-Question H2 Sections */}
          <div className="space-y-8 mb-12">
            {activeCourse.sections.map(sec => (
              <section
                key={sec.h2QuestionEn}
                className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-6"
              >
                <h2 className="text-xl sm:text-2xl font-bold text-white mb-3">
                  {lang === 'en' ? sec.h2QuestionEn : sec.h2QuestionHi}
                </h2>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  {lang === 'en' ? sec.answerEn : sec.answerHi}
                </p>
              </section>
            ))}
          </div>

          {/* Embedded Course FAQs */}
          <section className="border-t border-slate-800 pt-10">
            <h2 className="text-2xl font-bold text-white mb-5">
              {lang === 'en'
                ? 'Common questions before enrolling'
                : 'Course join karne se pehle common sawaal'}
            </h2>
            <div className="space-y-4">
              {activeCourse.faqs.map(faq => (
                <div
                  key={faq.question}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5"
                >
                  <h3 className="font-semibold text-white text-base mb-2">{faq.question}</h3>
                  <p className="text-sm text-slate-300">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>
        </main>

        <PublicFooter />
      </div>
    )
  }

  // Courses Directory Overview (/courses)
  const directorySchemas = [
    getBreadcrumbSchema([
      { name: 'Home', url: '/' },
      { name: 'Courses Directory', url: '/courses' },
    ]),
    getFAQSchema([
      {
        question: 'How to choose the right course for your career?',
        answer:
          'Choose Python or Web Development for software engineering, SEO or Digital Marketing for organic growth, Graphic Design for visuals, or Tests A+ for JEE/NEET.',
      },
      {
        question: 'What certificate will you get after finishing a course?',
        answer:
          'All structured tracks provide a LearningHub certificate verifiable publicly with a unique ID.',
      },
    ]),
  ]

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      <SEO
        title="Online Coding, AI, SEO, Design & Exam Prep Courses | LearningHub Catalog"
        description="Explore beginner-friendly online courses in Hindi and English: Python, Web Development, SEO, AI Basics, Graphic Design, plus JEE/NEET PYQs and DSA tracks."
        canonical="https://learninghub.app/courses"
        jsonLd={directorySchemas}
      />

      <PublicHeader />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <header className="mb-10 border-b border-slate-800 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-medium text-blue-400">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Structured Tracks • Free Starter Access
            </span>

            <button
              type="button"
              onClick={() => setLang(prev => (prev === 'en' ? 'hi' : 'en'))}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-xs font-semibold text-slate-200 transition-colors"
            >
              <Languages className="w-4 h-4 text-amber-400" aria-hidden="true" />
              {lang === 'en' ? 'Switch to Hinglish / हिंदी' : 'Switch to English'}
            </button>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
            {lang === 'en'
              ? 'Online Coding, AI, SEO & Competitive Exam Courses in Hindi & English'
              : 'Beginners Ke Liye Coding, AI, SEO Aur Exam Prep Courses (Hindi + English)'}
          </h1>

          <p className="mt-4 text-base sm:text-lg text-slate-300 max-w-3xl leading-relaxed">
            {lang === 'en'
              ? 'Practical 30-to-60 day skill tracks with real exercises, verified certificates, and zero coaching hype.'
              : 'Clear 30-se-60 din ke structured learning paths, projects aur certificates ke saath.'}
          </p>
        </header>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-2 mb-8">
          {['All', 'Coding & AI', 'Design & Marketing', 'Competitive Exams'].map(cat => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                categoryFilter === cat
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Courses Grid */}
        <section className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 mb-14">
          {filteredCourses.map(course => (
            <article
              key={course.slug}
              className="bg-slate-900/80 border border-slate-800 hover:border-amber-400/50 rounded-2xl p-6 flex flex-col justify-between transition-colors"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
                  <span className="font-mono text-amber-400">{course.category}</span>
                  <span>{course.durationLabel}</span>
                </div>
                <h2 className="text-lg font-bold text-white mb-2">
                  {lang === 'en' ? course.h1Heading : course.h1HeadingHi}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                  {lang === 'en' ? course.summaryEn : course.summaryHi}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-400">{course.languagesLabel}</span>
                <Link
                  to={`/courses/${course.slug}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 hover:text-amber-300"
                >
                  View Syllabus
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </section>

        {/* Customer-Question Guidance Section */}
        <section className="grid md:grid-cols-2 gap-6">
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-2">
              {lang === 'en'
                ? 'How to choose the right course as a beginner?'
                : 'Beginners apna pehla course kaise choose karein?'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {lang === 'en'
                ? 'Start with Python if you enjoy automation, AI, or data logic. Pick Web Development if you prefer visual interfaces and freelance websites. Select SEO or Digital Marketing for content growth careers, or Tests A+ for JEE/NEET/BITSAT.'
                : 'Automation aur AI ke liye Python se shuru karein; websites banane ke liye Web Dev; traffic growth ke liye SEO; aur exams ke liye Tests A+ choose karein.'}
            </p>
          </div>
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-xl font-bold text-white mb-2">
              {lang === 'en'
                ? 'What certificate will I get after completion?'
                : 'Course complete karne ke baad kaisa certificate milega?'}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              {lang === 'en'
                ? 'Every completed track generates a digitally signed certificate with a public lookup link at /verify-certificate that recruiters and colleges can verify directly.'
                : 'Track complete karne par verifiable digital certificate milta hai jise recruiter directly /verify-certificate par check kar sakta hai.'}
            </p>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}

