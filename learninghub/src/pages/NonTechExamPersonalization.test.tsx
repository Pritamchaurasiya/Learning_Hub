import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '../test/test-utils'
import { render } from '../test/test-utils'
import { useLearningContextStore } from '../stores/useLearningContextStore'
import { testsAService } from '../services/testsAService'
import { contestService } from '../services/contestService'
import { revisionService } from '../services/revisionService'
import { curriculumService } from '../services/curriculumService'
import { aiTutorService } from '../services/aiTutorService'
import ContestPage from './ContestPage'
import { RevisionPage } from './RevisionPage'
import AITutorPage from './AITutorPage'

vi.mock('../services/aiTutorService', () => ({
  aiTutorService: {
    getChatHistory: vi.fn().mockResolvedValue({
      data: [{ id: 'sess-1', title: 'Civil Services Strategy', createdAt: new Date().toISOString() }],
    }),
    getChatSession: vi.fn().mockResolvedValue({
      data: {
        id: 'sess-1',
        title: 'Civil Services Strategy',
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            content: 'Hello! I am your Civil Services exam mentor.',
            createdAt: new Date().toISOString(),
          },
        ],
      },
    }),
    createChatSession: vi.fn().mockResolvedValue({
      data: { id: 'sess-2', title: 'New Chat', createdAt: new Date().toISOString() },
    }),
    deleteChatSession: vi.fn().mockResolvedValue({ status: 204 }),
  },
}))

describe('Non-Tech & Competitive Exam Personalization Integration', () => {
  afterEach(() => {
    useLearningContextStore.setState({
      trackMode: 'ALL',
      activeExam: null,
    })
  })

  beforeEach(() => {
    vi.clearAllMocks()
    useLearningContextStore.setState({
      trackMode: 'EXAM_PREP',
      activeExam: {
        id: 'exam-upsc-cse',
        slug: 'upsc-civil-services',
        name: 'UPSC Civil Services',
        category: 'Government & Civil Services',
        standardDuration: 120,
        negativeMarking: true,
        markingScheme: '+2 / -0.66',
        totalQuestions: 100,
        passingCutoff: 95,
        blueprint: {
          subjects: ['Indian Polity', 'Modern History', 'Geography', 'Economy'],
          durationMinutes: 120,
          totalMarks: 200,
          negativePenaltyPercent: 33,
        },
      },
    })
  })

  it('testsAService filters out SWE and DSA tests when isTechTrack is false', async () => {
    const res = await testsAService.getTests({ isTechTrack: false })
    expect(res.status).toBe('success')
    expect(res.data.length).toBeGreaterThanOrEqual(1)

    // Verify non-tech mocks are present
    const titles = res.data.map(t => t.title)
    expect(titles).toContain('UPSC Civil Services Prelims All-India Mock (GS Paper 1)')
    expect(titles).toContain('SSC CGL Tier-1 Comprehensive All-India Mock Test')

    // Verify tech and DSA tests are omitted
    expect(titles).not.toContain('Data Structures & Algorithmic Complexity Benchmark')
    expect(titles).not.toContain('Distributed System Design & Microservices Evaluation')
    expect(titles).not.toContain('Modern TypeScript & Frontend Engineering Assessment')
  })

  it('testsAService includes tech tests when isTechTrack is true', async () => {
    const res = await testsAService.getTests({ isTechTrack: true })
    const titles = res.data.map(t => t.title)
    expect(titles).toContain('Data Structures & Algorithmic Complexity Benchmark')
  })

  it('contestService filters out software/tech duels when isTechTrack is false', async () => {
    const res = await contestService.getContests(false)
    expect(res.status).toBe('success')
    const titles = res.data.map(c => c.title)
    expect(titles).toContain('UPSC Prelims GS-1 All-India Open Mega Mock')
    expect(titles).toContain('SSC CGL Tier-1 National Speed & Accuracy Championship')
    expect(titles).not.toContain('Weekly Algorithmic & Data Structures Duel #42')
    expect(titles).not.toContain('Distributed Systems & Microservices Hack')
  })

  it('revisionService loads non-tech competitive exam flashcards when isTechTrack is false', async () => {
    const res = await revisionService.getDailyDeck(undefined, undefined, 30, false)
    expect(res.cards.length).toBeGreaterThanOrEqual(1)
    const topics = res.cards.map(c => c.topic)
    expect(topics).toContain('Indian Polity')
    expect(topics).toContain('Quantitative Aptitude')
    expect(topics).toContain('Modern Indian History')
    expect(topics).not.toContain('Dynamic Programming')
  })

  it('curriculumService adapts fallback study plan to selected non-tech exam', async () => {
    const upscPlan = await curriculumService.getPlan('UPSC Civil Services', false)
    expect(upscPlan.data.plan.title).toContain('UPSC Civil Services Prelims')
    expect(upscPlan.data.plan.modules[0].domain).toContain('Polity')

    const sscPlan = await curriculumService.getPlan('SSC CGL', false)
    expect(sscPlan.data.plan.title).toContain('SSC CGL Tier-1')
    expect(sscPlan.data.plan.modules[0].domain).toContain('Quantitative')
  })

  it('renders ContestPage with All-India Exam Contests and exam contests for non-tech track', async () => {
    vi.spyOn(contestService, 'getContests').mockResolvedValue({
      status: 'success',
      data: [
        {
          contest_id: 'contest-upsc-prelims-mega',
          title: 'UPSC Prelims GS-1 All-India Open Mega Mock',
          start_time: new Date().toISOString(),
          end_time: new Date(Date.now() + 3600000).toISOString(),
          status: 'active',
          participants: 12000,
          problem_count: 100,
          difficulty: 'hard',
        },
      ],
    })
    vi.spyOn(contestService, 'getContestResults').mockResolvedValue({
      status: 'success',
      data: [],
    })

    render(<ContestPage />)

    const title = await screen.findByText(/All-India Exam Contests/i)
    expect(title).toBeInTheDocument()

    const examCards = screen.getAllByText(/UPSC Prelims GS-1 All-India Open Mega Mock/i)
    expect(examCards.length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByText(/Weekly Algorithmic & Data Structures Duel/i)).not.toBeInTheDocument()
  })

  it('renders AITutorPage with exam-focused quick action prompts when on exam track', async () => {
    const now = new Date().toISOString()
    vi.spyOn(aiTutorService, 'getChatHistory').mockResolvedValue({
      status: 'success',
      count: 1,
      data: [{ id: 'sess-1', title: 'Civil Services Strategy', messages: [], createdAt: now, updatedAt: now }],
    })
    vi.spyOn(aiTutorService, 'getChatSession').mockResolvedValue({
      status: 'success',
      data: {
        id: 'sess-1',
        title: 'Civil Services Strategy',
        messages: [],
        createdAt: now,
        updatedAt: now,
      },
    })

    render(<AITutorPage />)

    // Wait for the textarea to be rendered first (indicating loading screen is gone)
    await screen.findByPlaceholderText(/Ask your tutor anything/i)

    const polityChip = await screen.findByText(/Polity & Constitution/i)
    expect(polityChip).toBeInTheDocument()

    expect(screen.getByText(/Quant Speed Shortcut/i)).toBeInTheDocument()
    expect(screen.getByText(/Mock Test Strategy/i)).toBeInTheDocument()
    expect(screen.getByText(/Economy & Budget/i)).toBeInTheDocument()

    // Coding quick actions must NOT be rendered
    expect(screen.queryByText(/DSA & Complexity/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Debug code/i)).not.toBeInTheDocument()
  })

  it('renders RevisionPage with Exam Formula & Revision Hub for non-tech track', async () => {
    render(<RevisionPage />)

    await waitFor(() => {
      expect(screen.getByText(/Exam Formula & Revision Hub/i)).toBeInTheDocument()
    })
  })
})
