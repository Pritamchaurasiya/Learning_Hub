import React from 'react'
import { Helmet } from 'react-helmet-async'

export interface SEOProps {
  title: string
  description?: string
  keywords?: string
  image?: string
  url?: string
  canonical?: string
  type?: string
  noindex?: boolean
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>
  googleVerification?: string
  locale?: string
  publishedTime?: string
  modifiedTime?: string
  author?: string
}

const SITE_ORIGIN = 'https://learninghub.app'

export const SEO: React.FC<SEOProps> = ({
  title,
  description = 'Learn Coding, Python, Web Dev, AI, SEO & Design in Hindi & English with certificates, or master JEE, NEET & BITSAT with 100,000+ chapter-wise PYQs and DSA practice.',
  keywords = 'LearningHub, coding courses in Hindi, learn Python in 30 days, SEO in Hindi, AI basics, JEE Main, NEET UG, Tests A+, DSA practice, web development',
  image = '/og-image.png',
  url,
  canonical,
  type = 'website',
  noindex = false,
  jsonLd,
  googleVerification,
  locale = 'en_IN',
  publishedTime,
  modifiedTime,
  author = 'LearningHub Academic Team',
}) => {
  const siteTitle = title.includes('LearningHub') ? title : `${title} | LearningHub`

  // Keep canonical/social URLs unified on https://learninghub.app without query noise
  const currentOrigin =
    typeof window !== 'undefined' &&
    window.location.origin &&
    !window.location.origin.includes('localhost') &&
    !window.location.origin.includes('127.0.0.1')
      ? window.location.origin
      : SITE_ORIGIN

  const currentPath =
    typeof window !== 'undefined' && window.location.pathname ? window.location.pathname : '/'

  const canonicalUrl = canonical || `${currentOrigin}${currentPath}`
  const pageUrl = url || canonicalUrl

  // Absolute image URL for social media / WhatsApp scrapers
  const absoluteImage = image.startsWith('http')
    ? image
    : `${currentOrigin}${image.startsWith('/') ? '' : '/'}${image}`

  return (
    <Helmet>
      {/* Standard Metadata */}
      <title>{siteTitle}</title>
      <meta name="description" content={description} />
      <meta name="keywords" content={keywords} />

      {/* Canonical Tag & AI Discovery Link */}
      <link rel="canonical" href={canonicalUrl} />
      <link rel="alternate" type="text/plain" title="LLMs Context" href={`${SITE_ORIGIN}/llms.txt`} />

      {/* Search Engine Crawl Directives */}
      <meta name="robots" content={noindex ? 'noindex, nofollow' : 'index, follow'} />

      {/* Google Search Console Verification */}
      {googleVerification && <meta name="google-site-verification" content={googleVerification} />}

      {/* Open Graph / Facebook / LinkedIn / WhatsApp */}
      <meta property="og:type" content={type} />
      <meta property="og:locale" content={locale} />
      <meta property="og:locale:alternate" content="hi_IN" />
      <meta property="og:site_name" content="LearningHub" />
      <meta property="og:url" content={pageUrl} />
      <meta property="og:title" content={siteTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={absoluteImage} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:type" content="image/png" />
      <meta
        property="og:image:alt"
        content="LearningHub - Coding, AI, SEO & Competitive Exam Practice in Hindi and English"
      />
      {type === 'article' && publishedTime && (
        <meta property="article:published_time" content={publishedTime} />
      )}
      {type === 'article' && modifiedTime && (
        <meta property="article:modified_time" content={modifiedTime} />
      )}
      {type === 'article' && author && <meta property="article:author" content={author} />}

      {/* Twitter Cards */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:site" content="@learninghub_app" />
      <meta name="twitter:creator" content="@learninghub_app" />
      <meta name="twitter:url" content={pageUrl} />
      <meta name="twitter:title" content={siteTitle} />
      <meta name="twitter:description" content={description} />
      <meta property="twitter:image" content={absoluteImage} />
      <meta
        property="twitter:image:alt"
        content="LearningHub - Coding, AI, SEO & Competitive Exam Practice in Hindi and English"
      />

      {/* Schema.org JSON-LD Structured Data */}
      {jsonLd && (
        <script type="application/ld+json">
          {JSON.stringify(jsonLd).replace(/</g, '\\u003c')}
        </script>
      )}
    </Helmet>
  )
}
