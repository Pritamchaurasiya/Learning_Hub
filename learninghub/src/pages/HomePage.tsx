import { memo, useEffect, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import { StudyLinks } from '../components/landing/StudyLinks'
import { ProductShowcase } from '../components/landing/ProductShowcase'
import { SEO } from '../components/SEO'
import { PublicHeader } from '../components/landing/PublicHeader'
import { HeroSection } from '../components/landing/HeroSection'
import { KeyboardShortcutsModal } from '../components/landing/KeyboardShortcutsModal'
import { useViewTransitionNavigate } from '../hooks/useViewTransitionNavigate'
import { initScrollEffectsFallback } from '../utils/scrollEffectsFallback'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
  Search,
  Leaf,
  Braces,
  Binary,
  Atom,
  Dna,
  Calculator,
  GraduationCap,
  NotebookPen,
  BookOpen,
} from 'lucide-react'
import { Wordmark } from '../components/landing/Wordmark'
import { fetchPublicLessons, starterLessons } from '../services/publicLessonCatalog'

const icons = new Map([
  ['bca', Braces],
  ['bsc-agriculture', Leaf],
  ['jee-advanced', Atom],
  ['jee-main', Atom],
  ['neet-ug', Dna],
  ['dsa-software-engineering', Binary],
  ['gate-cse', GraduationCap],
  ['bitsat', Calculator],
  ['cbse-class-12', NotebookPen],
])

function LessonDirectory() {
  const vtNavigate = useViewTransitionNavigate()
  const { data, isPaused, isError, refetch, isFetching } = useQuery({
    queryKey: ['public-study-catalog'],
    queryFn: fetchPublicLessons,
    initialData: starterLessons,
    initialDataUpdatedAt: 0,
    retry: false,
    staleTime: 60000,
  })
  const [filter, setFilter] = useState('All')
  const [search, setSearch] = useState('')
  const terms = search.toLowerCase().trim().split(/\s+/)
  const visible = data.filter(p => {
    const text = [p.name, p.slug, p.lesson.title].join(' ').toLowerCase()
    if (!terms.every(term => text.includes(term))) return false
    if (filter === 'All') return true
    const degree = p.slug === 'bca' || p.slug === 'bsc-agriculture'
    return filter === 'Degrees' ? degree : !degree
  })
  const handleLessonClick = (event: MouseEvent<HTMLAnchorElement>, to: string) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.defaultPrevented
    ) {
      return
    }
    event.preventDefault()
    vtNavigate(to, {
      transitionSource: event.currentTarget,
      transitionName: 'lh-lesson-hero',
    })
  }
  return (
    <section
      className="lh-directory lh-wrap lh-cq-panel lh-reveal-on-scroll lh-cv-section"
      id="lessons"
      tabIndex={-1}
    >
      <div className="lh-directory-heading lh-cq-split-card">
        <div>
          <h2>Explore lessons</h2>
          <p>Sign in to read a worked example and try its practice test.</p>
        </div>
        {Boolean(data.length) && (
          <div className="lh-filters">
            <label className="lh-search">
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search lessons"
                maxLength={120}
                placeholder="Search lessons"
                value={search}
                onChange={event => setSearch(event.target.value)}
              />
            </label>
            <div className="lh-switch" role="group" aria-label="Filter lessons">
              {['All', 'Degrees', 'Exam & skills'].map(label => (
                <button
                  key={label}
                  aria-pressed={filter === label}
                  type="button"
                  onClick={() => setFilter(label)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {(isPaused || isError) && (
        <div role="status" className="lh-wait mb-4">
          {isPaused
            ? 'Offline. Showing the last available lesson list.'
            : 'Could not refresh lessons.'}{' '}
          {!isPaused && (
            <button
              disabled={isFetching}
              type="button"
              className="underline"
              onClick={() => void refetch()}
            >
              {isFetching ? 'Refreshing…' : 'Try again'}
            </button>
          )}
        </div>
      )}
      {!visible.length ? (
        data.length ? (
          <p role="status">
            No matching lessons.{' '}
            <button
              type="button"
              className="underline"
              onClick={() => {
                setFilter('All')
                setSearch('')
              }}
            >
              Clear filters
            </button>
          </p>
        ) : (
          <p>
            No lessons available here yet.{' '}
            <Link className="underline" to="/practice">
              Try free practice
            </Link>
          </p>
        )
      ) : (
        <div className="lh-lessons lh-card-grid-cq">
          {visible.map(({ name, slug, lesson }) => {
            const Icon = icons.get(slug) ?? BookOpen
            const to = `/library?lesson=${encodeURIComponent(lesson.id)}`
            return (
              <Link
                key={lesson.id}
                to={to}
                className="lh-lesson-card-reveal"
                onClick={event => handleLessonClick(event, to)}
              >
                <span className="lh-course-symbol">
                  <Icon size={22} aria-hidden="true" />
                </span>
                <div>
                  <strong>{name}</strong>
                  <span>{lesson.title}</span>
                </div>
                <ArrowUpRight size={18} aria-hidden="true" />
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}

const HomePage = memo(function HomePage() {
  const vtNavigate = useViewTransitionNavigate()
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

  useEffect(() => initScrollEffectsFallback(), [])

  useEffect(() => {
    const toggleShortcuts = (event: KeyboardEvent) => {
      if (
        event.key !== '?' ||
        event.repeat ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return
      if (
        event.target instanceof Element &&
        event.target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
        )
      )
        return
      const modal = document.querySelector('[aria-modal="true"]')
      if (modal && modal.getAttribute('aria-labelledby') !== 'landing-shortcuts-title') return
      event.preventDefault()
      setShortcutsOpen(open => !open)
    }
    window.addEventListener('keydown', toggleShortcuts)
    return () => window.removeEventListener('keydown', toggleShortcuts)
  }, [])

  return (
    <div className="lh-public">
      <div className="lh-scroll-progress" aria-hidden="true" />
      <SEO
        title="LearningHub | Lessons and practice tests"
        description="Try a free practice set, review worked examples and follow updates for your exam or degree."
      />
      <PublicHeader onOpenShortcuts={() => setShortcutsOpen(true)} />
      <main>
        <HeroSection
          onStartFree={track =>
            vtNavigate(track === 'engineering' ? '/practice?track=engineering' : '/practice')
          }
          onViewDemo={() => {
            const lessons = document.getElementById('lessons')
            lessons?.focus({ preventScroll: true })
            lessons?.scrollIntoView()
          }}
        />
        <StudyLinks />
        <ProductShowcase />
        <LessonDirectory />
      </main>
      <footer className="lh-bottom lh-wrap">
        <Wordmark />
        <Link to="/practice">Free practice</Link>
        <Link to="/updates">Student Updates</Link>
        <Link to="/auth">Sign in</Link>
        <button type="button" onClick={() => setShortcutsOpen(true)}>
          Keyboard shortcuts
        </button>
      </footer>
      <KeyboardShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  )
})
export default HomePage
