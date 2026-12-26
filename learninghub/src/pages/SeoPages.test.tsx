import { describe, it, expect } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { render } from '../test/test-utils'
import FaqPage from './FaqPage'
import CoursesDirectoryPage from './CoursesDirectoryPage'
import BlogPage from './BlogPage'
import BlogPostPage from './BlogPostPage'
import { STUDENT_QUESTIONS, PUBLIC_COURSES, BLOG_ARTICLES } from '../data/seoContentData'

const HYPE_WORDS_RE = /\b(guaranteed|cheapest|#1 best)\b/i

describe('LearningHub Public SEO Pages', () => {
  it('contains 30+ bilingual questions and structured courses/articles without hype words', () => {
    expect(STUDENT_QUESTIONS.length).toBeGreaterThanOrEqual(30)
    expect(PUBLIC_COURSES.length).toBeGreaterThanOrEqual(6)
    expect(BLOG_ARTICLES.length).toBeGreaterThanOrEqual(5)

    for (const course of PUBLIC_COURSES) {
      expect(course.seoTitle).not.toBe(course.h1Heading)
      expect(course.h1Heading).not.toMatch(HYPE_WORDS_RE)
    }

    for (const article of BLOG_ARTICLES) {
      expect(article.seoTitle).not.toBe(article.h1Heading)
      expect(article.h1Heading).not.toMatch(HYPE_WORDS_RE)
    }
  })

  it('renders FaqPage with exactly one H1, search filter, and Hinglish toggle', () => {
    render(<FaqPage />)

    const h1s = screen.getAllByRole('heading', { level: 1 })
    expect(h1s).toHaveLength(1)
    expect(h1s[0].textContent).toMatch(/Frequently Asked Questions/i)

    // Switch to Hindi / Hinglish
    const langBtn = screen.getByRole('button', { name: /Switch FAQ Language/i })
    fireEvent.click(langBtn)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Real Sawaal/i)

    // Filter by keyword
    const searchBox = screen.getByRole('searchbox')
    fireEvent.change(searchBox, { target: { value: 'Python' } })
    expect(screen.getAllByText(/Python/i).length).toBeGreaterThan(0)
  })

  it('renders CoursesDirectoryPage catalog and single /courses/python landing page', () => {
    render(<CoursesDirectoryPage />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)

    render(
      <Routes>
        <Route path="/courses/:slug" element={<CoursesDirectoryPage />} />
      </Routes>,
      { route: '/courses/python' }
    )

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Learn Python Programming from Scratch/i,
      })
    ).toBeInTheDocument()
  })

  it('renders BlogPage archive and BlogPostPage 30-day Python roadmap', () => {
    render(<BlogPage />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)

    render(
      <Routes>
        <Route path="/blog/:slug" element={<BlogPostPage />} />
      </Routes>,
      { route: '/blog/how-to-learn-python-from-scratch-in-30-days' }
    )

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /How to Learn Python from Scratch in 30 Days/i,
      })
    ).toBeInTheDocument()
    expect(screen.getByText(/Quick Answer/i)).toBeInTheDocument()
  })
})
