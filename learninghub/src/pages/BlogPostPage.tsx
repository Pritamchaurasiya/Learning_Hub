import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Clock, Languages, BookOpen } from 'lucide-react'
import { SEO } from '../components/SEO'
import { PublicHeader } from '../components/landing/PublicHeader'
import { PublicFooter } from '../components/landing/PublicFooter'
import { BLOG_ARTICLES, type ContentLanguage } from '../data/seoContentData'
import { getArticleSchema, getBreadcrumbSchema, getFAQSchema } from '../utils/seoSchemas'

export default function BlogPostPage() {
  const { slug } = useParams<{ slug: string }>()
  const [lang, setLang] = useState<ContentLanguage>('en')

  const article = useMemo(() => BLOG_ARTICLES.find(a => a.slug === slug), [slug])

  if (!article) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
        <SEO
          title="Guide Not Found | LearningHub Blog"
          description="Browse LearningHub bilingual guides for coding, Python, SEO, AI, and JEE/NEET preparation."
          noindex={true}
        />
        <PublicHeader />
        <main className="flex-1 max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
          <h1 className="text-3xl font-bold">Guide not found</h1>
          <p className="text-slate-400 text-sm">
            The requested roadmap could not be found. Browse all step-by-step guides below.
          </p>
          <Link
            to="/blog"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-sm"
          >
            Back to All Guides
          </Link>
        </main>
        <PublicFooter />
      </div>
    )
  }

  const schemas = [
    getBreadcrumbSchema([
      { name: 'Home', url: '/' },
      { name: 'Blog', url: '/blog' },
      { name: article.h1Heading, url: `/blog/${article.slug}` },
    ]),
    getArticleSchema({
      headline: article.h1Heading,
      description: article.metaDescription,
      slug: article.slug,
      datePublished: article.publishedAt,
      dateModified: article.updatedAt,
      keywords: [article.category, 'LearningHub', 'Hindi', 'English'],
    }),
    getFAQSchema(article.faqs),
  ]

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col font-sans">
      <SEO
        title={article.seoTitle}
        description={article.metaDescription}
        type="article"
        publishedTime={article.publishedAt}
        modifiedTime={article.updatedAt}
        canonical={`https://learninghub.app/blog/${article.slug}`}
        jsonLd={schemas}
      />

      <PublicHeader />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <Link
            to="/blog"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            All Study Guides
          </Link>

          <button
            type="button"
            onClick={() => setLang(prev => (prev === 'en' ? 'hi' : 'en'))}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-amber-400 text-xs font-semibold text-slate-200 transition-colors"
          >
            <Languages className="w-4 h-4 text-amber-400" aria-hidden="true" />
            {lang === 'en' ? 'Read in Hinglish / हिंदी' : 'Switch to English'}
          </button>
        </div>

        <article>
          <header className="mb-8 border-b border-slate-800 pb-8">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mb-4">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 font-semibold">
                {article.category}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {article.readingMinutes} min read
              </span>
              <span>Updated {article.updatedAt}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white">
              {lang === 'en' ? article.h1Heading : article.h1HeadingHi}
            </h1>

            {/* First-100-words direct summary box for search & AI snippets */}
            <div className="mt-6 bg-slate-900/90 border-l-4 border-amber-400 rounded-r-xl p-5">
              <p className="text-xs font-mono uppercase tracking-wider text-amber-400 mb-1.5">
                Quick Answer
              </p>
              <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                {lang === 'en' ? article.directAnswerEn : article.directAnswerHi}
              </p>
            </div>
          </header>

          {/* Main customer-question sections */}
          <div className="space-y-8 mb-12">
            {article.sections.map(sec => (
              <section key={sec.h2Question} className="space-y-4">
                <h2 className="text-2xl font-bold text-white">
                  {lang === 'en' ? sec.h2Question : sec.h2QuestionHi}
                </h2>
                <p className="text-base text-slate-300 leading-relaxed">
                  {lang === 'en' ? sec.bodyEn : sec.bodyHi}
                </p>

                {sec.subSteps && sec.subSteps.length > 0 && (
                  <div className="space-y-3 pl-4 border-l border-slate-800">
                    {sec.subSteps.map(sub => (
                      <div key={sub.h3Title} className="bg-slate-900/50 rounded-xl p-4">
                        <h3 className="text-base font-semibold text-amber-300 mb-1.5">
                          {sub.h3Title}
                        </h3>
                        <p className="text-sm text-slate-300 leading-relaxed">
                          {lang === 'en' ? sub.detailEn : sub.detailHi}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>

          {/* Embedded FAQ section matching FAQ JSON-LD */}
          <section className="border-t border-slate-800 pt-10 mb-12">
            <h2 className="text-2xl font-bold text-white mb-4">Frequently Asked Questions</h2>
            <div className="space-y-3">
              {article.faqs.map(faq => (
                <div
                  key={faq.question}
                  className="bg-slate-900/70 border border-slate-800 rounded-xl p-5"
                >
                  <h3 className="font-semibold text-white text-base mb-1.5">{faq.question}</h3>
                  <p className="text-sm text-slate-300">{faq.answer}</p>
                </div>
              ))}
            </div>
          </section>

          {/* CTA Banner */}
          <aside className="bg-slate-900 border border-slate-700 rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-amber-400 mb-1 flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                Ready to Start Practicing?
              </p>
              <p className="text-lg font-bold text-white">
                Follow this roadmap inside LearningHub with guided checkpoints & free starter
                access.
              </p>
            </div>
            <Link
              to={article.ctaRoute}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm whitespace-nowrap transition-colors"
            >
              {article.ctaLabelEn}
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </aside>
        </article>
      </main>

      <PublicFooter />
    </div>
  )
}
