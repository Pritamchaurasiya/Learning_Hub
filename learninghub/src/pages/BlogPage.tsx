import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Clock, Languages, ArrowRight, Search } from 'lucide-react'
import { SEO } from '../components/SEO'
import { PublicHeader } from '../components/landing/PublicHeader'
import { PublicFooter } from '../components/landing/PublicFooter'
import { BLOG_ARTICLES, type ContentLanguage } from '../data/seoContentData'
import { getBreadcrumbSchema } from '../utils/seoSchemas'

export default function BlogPage() {
  const [lang, setLang] = useState<ContentLanguage>('en')
  const [query, setQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('All')

  const filteredArticles = useMemo(() => {
    const q = query.trim().toLowerCase()
    return BLOG_ARTICLES.filter(post => {
      const catOk = selectedCategory === 'All' || post.category === selectedCategory
      if (!catOk) return false
      if (!q) return true
      return (
        post.h1Heading.toLowerCase().includes(q) ||
        post.h1HeadingHi.toLowerCase().includes(q) ||
        post.directAnswerEn.toLowerCase().includes(q)
      )
    })
  }, [query, selectedCategory])

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      <SEO
        title="30-Day Coding, Python, SEO & Exam Preparation Guides | LearningHub Blog"
        description="Actionable step-by-step roadmaps in Hindi & English: learn Python in 30 days, start coding without a degree, master SEO & llms.txt, and raise JEE/NEET CBT scores."
        canonical="https://learninghub.app/blog"
        jsonLd={getBreadcrumbSchema([
          { name: 'Home', url: '/' },
          { name: 'Guides & Blog', url: '/blog' },
        ])}
      />

      <PublicHeader />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <header className="mb-10 border-b border-slate-800 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs font-medium text-emerald-400">
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              30-Day Learning Playbooks
            </span>

            <button
              type="button"
              onClick={() => setLang(prev => (prev === 'en' ? 'hi' : 'en'))}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-xs font-semibold text-slate-200 transition-colors"
            >
              <Languages className="w-4 h-4 text-amber-400" aria-hidden="true" />
              {lang === 'en' ? 'Read in Hinglish / हिंदी' : 'Switch to English'}
            </button>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
            {lang === 'en'
              ? 'Step-by-Step Coding, SEO, AI & Exam Preparation Guides'
              : 'Coding, Python, SEO Aur Exam Prep Ke Step-by-Step Hindi + English Guides'}
          </h1>

          <p className="mt-4 text-base sm:text-lg text-slate-300 max-w-3xl leading-relaxed">
            {lang === 'en'
              ? 'Every article answers one real student question cleanly in the first 100 words, followed by weekly milestones and FAQs.'
              : 'Har guide ke pehle 100 words me direct jawab aur uske baad practical 30-day action plan milta hai.'}
          </p>
        </header>

        <div className="flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between mb-8">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search guides..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'All',
              'Python & Coding',
              'SEO & Digital Skills',
              'Competitive Exams',
              'AI & DSA',
            ].map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  selectedCategory === cat
                    ? 'bg-amber-400 text-slate-950 border-amber-400'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <section className="grid md:grid-cols-2 gap-6">
          {filteredArticles.map(article => (
            <article
              key={article.slug}
              className="bg-slate-900/80 border border-slate-800 hover:border-amber-400/50 rounded-2xl p-6 flex flex-col justify-between transition-colors"
            >
              <div>
                <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
                  <span className="font-mono text-amber-400">{article.category}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    {article.readingMinutes} min read
                  </span>
                </div>

                <h2 className="text-xl font-bold text-white mb-3">
                  {lang === 'en' ? article.h1Heading : article.h1HeadingHi}
                </h2>

                <p className="text-sm text-slate-300 leading-relaxed mb-5">
                  {lang === 'en' ? article.directAnswerEn : article.directAnswerHi}
                </p>
              </div>

              <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-400">Updated {article.updatedAt}</span>
                <Link
                  to={`/blog/${article.slug}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 hover:text-amber-300"
                >
                  Read Full Guide
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </section>
      </main>

      <PublicFooter />
    </div>
  )
}
