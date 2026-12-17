import publicLessons from '../data/publicLessons.json'
import { memo, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { SEO } from '../components/SEO'
import { PublicHeader } from '../components/landing/PublicHeader'
import { HeroSection } from '../components/landing/HeroSection'
import { KeyboardShortcutsModal } from '../components/landing/KeyboardShortcutsModal'
import { useQuery } from '@tanstack/react-query'
import {
  ArrowUpRight,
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

type Path = { slug: string; name: string; lesson: { id: string; title: string } }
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
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['public-study-catalog'],
    queryFn: async ({ signal }) => {
      // No session cookie, account retries or auth redirects for public lesson titles.
      const response = await fetch(`${import.meta.env.VITE_API_URL}/study/catalog`, {
        // Allow the same cold-start window as sign-in. The rest of the page stays interactive.
        signal: AbortSignal.any([signal, AbortSignal.timeout(75000)]),
        credentials: 'omit',
      })
      if (!response.ok) throw new Error('Catalog unavailable')
      const result = (await response.json()) as { data: Path[] }
      if (!Array.isArray(result.data)) throw new Error('Catalog unavailable')
      return result.data
    },
    retry: false,
    staleTime: 60000,
  })
  const [filter, setFilter] = useState('All')
  // Render only public titles from the release while the API wakes. A live empty
  // list is authoritative. Never cache enrollment or a student's progress here.
  const directory = data ?? publicLessons
  const visible = directory.filter(p => {
    if (filter === 'All') return true
    const degree = p.slug === 'bca' || p.slug === 'bsc-agriculture'
    return filter === 'Degrees' ? degree : !degree
  })
  return (
    <section className="lh-directory lh-wrap" id="lessons">
      <div className="lh-directory-heading">
        <div>
          <h2>Explore lessons</h2>
          <p role="status">
            {isLoading
              ? 'Checking for new lessons…'
              : 'Sign in to read a worked example and try its practice test.'}
          </p>
        </div>
        {Boolean(directory.length) && (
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
        )}
      </div>
      {isError && !data && (
        <div role="status" className="lh-wait">
          Showing the last published list.{' '}
          <button
            disabled={isFetching}
            type="button"
            className="underline"
            onClick={() => void refetch()}
          >
            Check for updates
          </button>{' '}
          or{' '}
          <Link className="underline" to="/practice">
            practise as a guest
          </Link>
          .
        </div>
      )}
      {!visible.length ? (
        <p>
          No lessons available here yet.{' '}
          <Link className="underline" to="/practice">
            Try free practice
          </Link>
        </p>
      ) : (
        <div className="lh-lessons">
          {visible.map(({ name, slug, lesson }) => {
            const Icon = icons.get(slug) ?? BookOpen
            return (
              <Link key={lesson.id} to={`/library?lesson=${encodeURIComponent(lesson.id)}`}>
                <span className="lh-course-symbol">
                  <Icon size={22} />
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
  const navigate = useNavigate()
  const [shortcutsOpen, setShortcutsOpen] = useState(false)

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
      <SEO
        title="LearningHub | Lessons and practice tests"
        description="Try a free practice set, review worked examples and follow updates for your exam or degree."
      />
      <PublicHeader onOpenShortcuts={() => setShortcutsOpen(true)} />
      <main>
        <HeroSection
          onStartFree={track =>
            void navigate(track === 'engineering' ? '/practice?track=engineering' : '/practice')
          }
          onViewDemo={() => void navigate('/library')}
        />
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
