import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { m, AnimatePresence } from 'framer-motion'
import { useViewTransitionNavigate } from '../hooks/useViewTransitionNavigate'
import {
  Search,
  BookOpen,
  Code2,
  Swords,
  Award,
  BarChart3,
  Calendar,
  MessageSquare,
  Radio,
  FileDown,
  Shield,
  Settings,
  Sparkles,
  Zap,
  ArrowRight,
  X,
  RotateCcw,
  BellRing,
  Bookmark,
  Trophy,
  FileText,
  Briefcase,
} from 'lucide-react'

interface CommandItem {
  id: string
  title: string
  description: string
  category: 'Navigation' | 'Practice' | 'Tools' | 'Community' | 'Admin'
  icon: typeof BookOpen
  path?: string
  action?: () => void
  keywords?: string[]
}

const COMMANDS: CommandItem[] = [
  {
    id: 'nav-dashboard',
    title: 'Dashboard',
    description: 'Overview of your learning streak, XP, and weekly goals',
    category: 'Navigation',
    icon: BarChart3,
    path: '/dashboard',
    keywords: ['home', 'overview', 'stats', 'streak'],
  },
  {
    id: 'nav-library',
    title: 'Course Library',
    description: 'Explore curated courses across Mathematics, CS, and Sciences',
    category: 'Navigation',
    icon: BookOpen,
    path: '/library',
    keywords: ['courses', 'subjects', 'syllabus', 'lessons'],
  },
  {
    id: 'nav-study-planner',
    title: 'Study Planner',
    description: 'Personalized study roadmap, daily milestones, and countdowns',
    category: 'Navigation',
    icon: Calendar,
    path: '/study-planner',
    keywords: ['schedule', 'tasks', 'roadmap', 'calendar', 'curriculum', 'syllabus', 'pacing'],
  },
  {
    id: 'nav-updates',
    title: 'Student Updates & Circulars',
    description: 'Official notifications, exam dates, deadlines, and syllabus circulars',
    category: 'Navigation',
    icon: BellRing,
    path: '/updates',
    keywords: ['updates', 'notices', 'circulars', 'announcements', 'deadlines', 'dates', 'news'],
  },
  {
    id: 'nav-bookmarks',
    title: 'Saved Bookmarks',
    description: 'Quick access to your saved problems, questions, and course notes',
    category: 'Navigation',
    icon: Bookmark,
    path: '/bookmarks',
    keywords: ['bookmarks', 'saved', 'favorites', 'stars'],
  },
  {
    id: 'practice-problems',
    title: 'DSA Problems',
    description: 'Solve coding problems with interactive editor and test cases',
    category: 'Practice',
    icon: Code2,
    path: '/problems',
    keywords: ['leetcode', 'code', 'dsa', 'algorithms', 'python', 'javascript', 'cpp'],
  },
  {
    id: 'practice-visualizer',
    title: 'Algorithm Visualizer',
    description:
      'Interactive stepping and animated execution of sorting, graph, and tree algorithms',
    category: 'Practice',
    icon: Code2,
    path: '/problems',
    keywords: [
      'visualizer',
      'algorithm visualizer',
      'sorting',
      'graph',
      'tree',
      'animation',
      'step',
    ],
  },
  {
    id: 'practice-arena-duel',
    title: '1v1 Arena Duel',
    description: 'Real-time 1v1 algorithm battle with Elo rating & live telemetry',
    category: 'Practice',
    icon: Swords,
    path: '/arena',
    keywords: ['duel', '1v1', 'arena', 'elo', 'versus', 'battle', 'pvp', 'ghost', 'multiplayer'],
  },
  {
    id: 'practice-interview-simulator',
    title: 'AI Technical Interview Simulator',
    description: 'Real-time audio & coding mock interview with dual Staff & Algo AI personas',
    category: 'Practice',
    icon: Sparkles,
    path: '/interview',
    keywords: [
      'interview',
      'mock',
      'faang',
      'system design',
      'alex',
      'sophia',
      'rubric',
      'audio',
      'voice',
    ],
  },
  {
    id: 'tool-verifiable-resume',
    title: 'Verifiable AI Resume & Career Portfolio',
    description:
      'ATS-optimized career resume synthesizing Arena Elo, BKT mastery & W3C DID credentials',
    category: 'Practice',
    icon: FileText,
    path: '/resume',
    keywords: [
      'resume',
      'cv',
      'ats',
      'portfolio',
      'did',
      'w3c',
      'career',
      'credentials',
      'hiring',
      'verifiable',
    ],
  },
  {
    id: 'practice-career-orchestrator',
    title: 'Autonomous Job Matching & Recruiter Grid',
    description:
      'Multi-agent recruiter simulation, frontier job match affinity & live salary negotiation',
    category: 'Practice',
    icon: Briefcase,
    path: '/career',
    keywords: [
      'job',
      'jobs',
      'career',
      'recruiter',
      'negotiation',
      'salary',
      'matching',
      'hiring',
      'offer',
    ],
  },
  {
    id: 'practice-revision',
    title: 'Spaced Revision Hub',
    description: 'SuperMemo SM-2+ spaced repetition flashcards & targeted mistake remediation',
    category: 'Practice',
    icon: RotateCcw,
    path: '/revision',
    keywords: [
      'flashcards',
      'revision',
      'supermemo',
      'spaced repetition',
      'memory',
      'formulas',
      'mistakes',
    ],
  },
  {
    id: 'practice-tests',
    title: 'Adaptive Mock Tests',
    description: 'Computerized Adaptive Tests (CAT/IRT) for JEE, NEET & SAT',
    category: 'Practice',
    icon: Award,
    path: '/tests-a',
    keywords: ['exam', 'mock', 'irt', 'quiz', 'test', 'jee', 'neet'],
  },
  {
    id: 'practice-contests',
    title: 'Live Contests',
    description: 'Compete in timed coding and examination contests',
    category: 'Practice',
    icon: Zap,
    path: '/contest',
    keywords: ['contest', 'competition', 'live', 'ranking', 'leaderboard'],
  },
  {
    id: 'tool-ai-tutor',
    title: 'AI Tutor',
    description: 'Ask questions, debug code, and explore concepts with AI',
    category: 'Tools',
    icon: Sparkles,
    path: '/ai-tutor',
    keywords: ['chat', 'gemini', 'socratic', 'assistant', 'explain', 'help'],
  },
  {
    id: 'tool-downloads',
    title: 'Offline Downloads',
    description: 'Access revision notes and offline PWA learning assets',
    category: 'Tools',
    icon: FileDown,
    path: '/downloads',
    keywords: ['offline', 'pdf', 'notes', 'revision'],
  },
  {
    id: 'comm-discussions',
    title: 'Discussions Forum',
    description: 'Ask doubts, share solutions, and discuss with peers',
    category: 'Community',
    icon: MessageSquare,
    path: '/discussions',
    keywords: ['forum', 'community', 'help', 'doubt', 'threads'],
  },
  {
    id: 'comm-live-classes',
    title: 'Live Classes',
    description: 'Attend live lectures with chat and interactive whiteboard',
    category: 'Community',
    icon: Radio,
    path: '/live-class',
    keywords: ['stream', 'lecture', 'mentor', 'video', 'session'],
  },
  {
    id: 'comm-leaderboard',
    title: 'Global Leaderboard',
    description: 'Check global XP rankings, division tiers, and active streaks',
    category: 'Community',
    icon: Award,
    path: '/leaderboard',
    keywords: ['rank', 'xp', 'leaderboard', 'streaks', 'gamification'],
  },
  {
    id: 'comm-achievements',
    title: 'Badges & Achievements',
    description: 'View unlocked badges, XP progression milestones, and streak trophies',
    category: 'Community',
    icon: Trophy,
    path: '/achievements',
    keywords: ['achievements', 'badges', 'trophies', 'xp', 'rewards', 'milestones'],
  },
  {
    id: 'enterprise-institutions',
    title: 'Enterprise Institution Hub',
    description: '1EdTech LTI 1.3 Advantage, LMS SSO, and Automated Grade Passback (AGS)',
    category: 'Admin',
    icon: Briefcase,
    path: '/institutions',
    keywords: [
      'lti',
      'lms',
      'canvas',
      'moodle',
      'blackboard',
      'sso',
      'institution',
      'university',
      'grade passback',
    ],
  },
  {
    id: 'admin-panel',
    title: 'Admin Control Center',
    description: 'Platform metrics, user management, and AI telemetry',
    category: 'Admin',
    icon: Shield,
    path: '/admin',
    keywords: ['admin', 'users', 'telemetry', 'analytics', 'audit'],
  },
  {
    id: 'settings-page',
    title: 'Settings & Security',
    description: 'Manage MFA, passkeys, themes, and notification preferences',
    category: 'Admin',
    icon: Settings,
    path: '/settings',
    keywords: ['theme', 'mfa', 'password', 'profile', 'preferences'],
  },
]

interface StoredVideoResume {
  key: string
  title: string
  route: string
  time: number
  updatedAt: number
}

function readLatestVideoResume(): StoredVideoResume | null {
  if (typeof localStorage === 'undefined') return null
  let best: StoredVideoResume | null = null
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith('lh-vid-')) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as unknown
      if (!parsed || typeof parsed !== 'object') continue
      const candidate = parsed as {
        time?: number
        title?: string
        route?: string
        updatedAt?: number
      }
      if (
        typeof candidate.time !== 'number' ||
        candidate.time < 3 ||
        typeof candidate.route !== 'string' ||
        !candidate.route.startsWith('/') ||
        candidate.route.startsWith('//') ||
        candidate.route.includes('\\')
      ) {
        continue
      }
      const updatedAt = typeof candidate.updatedAt === 'number' ? candidate.updatedAt : 0
      if (!best || updatedAt > best.updatedAt) {
        best = {
          key,
          title: candidate.title || 'Last video lesson',
          route: candidate.route,
          time: candidate.time,
          updatedAt,
        }
      }
    }
  } catch {
    return null
  }
  return best
}

function formatResumeTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [latestVideo, setLatestVideo] = useState<StoredVideoResume | null>(null)
  const navigate = useViewTransitionNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsOpen(prev => !prev)
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
      prevFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null
      setQuery('')
      setSelectedIndex(0)
      setLatestVideo(readLatestVideoResume())
      const t = window.setTimeout(() => inputRef.current?.focus(), 40)
      return () => window.clearTimeout(t)
    } else if (prevFocusRef.current) {
      prevFocusRef.current.focus?.()
      prevFocusRef.current = null
    }
    return undefined
  }, [isOpen])

  const allCommands = useMemo<CommandItem[]>(() => {
    const dynamic: CommandItem[] = []
    if (latestVideo) {
      dynamic.push({
        id: 'resume-last-video',
        title: `Resume: ${latestVideo.title}`,
        description: `Continue local video playback from ${formatResumeTime(latestVideo.time)}`,
        category: 'Tools',
        icon: Radio,
        path: latestVideo.route,
        keywords: ['resume', 'video', 'continue', 'lesson', 'watch'],
      })
    }
    dynamic.push(
      {
        id: 'practice-free-studio',
        title: 'Start Free Practice',
        description: 'Open step-by-step guided practice across tracks',
        category: 'Practice',
        icon: Sparkles,
        path: '/practice',
        keywords: ['free', 'practice', 'guided', 'studio', 'tutor'],
      },
      {
        id: 'tool-toggle-zen',
        title: 'Toggle Zen / Focus Mode',
        description: 'Hide or restore secondary workspace distractions while studying',
        category: 'Tools',
        icon: Zap,
        action: () => {
          document.documentElement.classList.toggle('lh-zen-mode')
        },
        keywords: ['zen', 'focus', 'distraction', 'fullscreen', 'minimal'],
      },
      {
        id: 'tool-toggle-motion',
        title: 'Toggle Reduced Motion Preview',
        description: 'Toggle calmer transitions and animations for this session',
        category: 'Tools',
        icon: RotateCcw,
        action: () => {
          document.documentElement.classList.toggle('lh-reduce-motion')
        },
        keywords: ['motion', 'animation', 'accessibility', 'a11y', 'calm'],
      }
    )
    return [...dynamic, ...COMMANDS]
  }, [latestVideo])

  const filteredCommands = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allCommands
    return allCommands
      .filter(cmd => {
        const matchTitle = cmd.title.toLowerCase().includes(q)
        const matchDesc = cmd.description.toLowerCase().includes(q)
        const matchCategory = cmd.category.toLowerCase().includes(q)
        const matchKeywords = cmd.keywords?.some(k => k.toLowerCase().includes(q))
        return matchTitle || matchDesc || matchCategory || matchKeywords
      })
      .sort((a, b) => {
        const score = (cmd: CommandItem) => {
          const titleLower = cmd.title.toLowerCase()
          if (titleLower === q) return 100
          if (titleLower.startsWith(q)) return 80
          if (titleLower.includes(q)) return 60
          if (cmd.keywords?.some(k => k.toLowerCase() === q)) return 50
          if (cmd.keywords?.some(k => k.toLowerCase().includes(q))) return 40
          return 20
        }
        return score(b) - score(a)
      })
  }, [query, allCommands])

  useEffect(() => {
    setSelectedIndex(0)
  }, [filteredCommands])

  const handleSelect = useCallback(
    (cmd: CommandItem) => {
      setIsOpen(false)
      if (cmd.action) {
        cmd.action()
      } else if (cmd.path) {
        navigate(cmd.path)
      }
    },
    [navigate]
  )

  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !dialogRef.current) return
    const focusables = Array.from(
      dialogRef.current.querySelectorAll<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    )
    if (focusables.length === 0) return
    const first = focusables[0]!
    const last = focusables[focusables.length - 1]!
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const handleInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex(prev => (prev + 1) % Math.max(1, filteredCommands.length))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex(
        prev => (prev - 1 + filteredCommands.length) % Math.max(1, filteredCommands.length)
      )
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (filteredCommands[selectedIndex]) {
        handleSelect(filteredCommands[selectedIndex])
      }
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[min(20vh,6rem)] px-4">
          <m.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            aria-hidden="true"
          />

          <m.div
            ref={dialogRef}
            onKeyDown={handleDialogKeyDown}
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="relative w-full max-w-2xl bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-800 overflow-hidden z-10"
          >
            <div className="flex items-center px-4 py-3.5 border-b border-gray-200 dark:border-gray-800 gap-3">
              <Search className="w-5 h-5 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              <input
                ref={inputRef}
                id="command-palette-input"
                name="command"
                aria-label="Search commands and pages"
                type="text"
                role="combobox"
                aria-expanded={isOpen}
                aria-controls="command-list"
                aria-autocomplete="list"
                placeholder="Search commands, resume video, Zen mode, or practice..."
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                className="flex-1 bg-transparent text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none"
              />
              <div className="flex items-center gap-1.5 text-xs text-gray-400 font-mono">
                <kbd className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-[10px]">
                  ESC
                </kbd>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close command palette"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              ref={listRef}
              id="command-list"
              role="listbox"
              aria-label="Command suggestions"
              className="max-h-[min(380px,55dvh)] overflow-y-auto p-2 space-y-0.5 custom-scrollbar"
            >
              {filteredCommands.length === 0 ? (
                <div className="py-12 text-center text-gray-400 dark:text-gray-500">
                  <p className="text-sm font-medium">No results found for &ldquo;{query}&rdquo;</p>
                  <p className="text-xs mt-1">Try searching for courses, problems, or tools.</p>
                </div>
              ) : (
                filteredCommands.map((cmd, idx) => {
                  const Icon = cmd.icon
                  const isSelected = idx === selectedIndex
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(cmd)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={`w-full text-left flex items-center justify-between px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-100'
                          : 'hover:bg-gray-50 dark:hover:bg-gray-800/50 text-gray-700 dark:text-gray-200'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-2 rounded-lg shrink-0 ${
                            isSelected
                              ? 'bg-indigo-600 text-white'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'
                          }`}
                        >
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="truncate">
                          <p className="text-sm font-semibold truncate">{cmd.title}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                            {cmd.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                        <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400">
                          {cmd.category}
                        </span>
                        {isSelected && (
                          <ArrowRight
                            className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </button>
                  )
                })
              )}
            </div>

            <div className="px-4 py-2.5 bg-gray-50 dark:bg-gray-950 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-[10px] font-mono">
                    ↑
                  </kbd>
                  <kbd className="px-1.5 py-0.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-[10px] font-mono">
                    ↓
                  </kbd>{' '}
                  Navigate
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded text-[10px] font-mono">
                    ↵
                  </kbd>{' '}
                  Open
                </span>
              </div>
              <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                LearningHub Quick Switcher
              </span>
            </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  )
}
