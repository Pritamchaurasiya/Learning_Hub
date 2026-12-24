import { fetchApi } from '../utils/api'
import type { CurriculumPlan, GenerateCurriculumInput } from '../types/curriculum'

export const FALLBACK_DEMO_PLAN: CurriculumPlan = {
  id: 'curr-demo-default',
  userId: 'demo-student',
  title: 'GATE Computer Science Master Curriculum (Balanced Track)',
  targetExam: 'GATE_CS',
  targetDate: new Date(Date.now() + 84 * 86400000).toISOString().split('T')[0],
  weeksRemaining: 12,
  weeklyStudyHours: 15,
  pacingMode: 'BALANCED',
  overallProgress: 28,
  estimatedReadinessScore: 74,
  bufferWeeks: 2,
  notes: 'Syllabus synthesized dynamically based on 12 weeks runway and 15 hrs/week commitment.',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  modules: [
    {
      id: 'mod-w1',
      weekNumber: 1,
      title: 'Week 1: Asymptotic Complexity & Divide and Conquer',
      description:
        'Master Master Theorem, recursive tree expansions, and optimal sorting partitions.',
      domain: 'Data Structures & Algorithms',
      targetHours: 15,
      actualHoursSpent: 12,
      status: 'COMPLETED',
      recommendedPracticeSlugs: ['two-sum', 'merge-intervals'],
      resourceLinks: [
        { type: 'visualizer', title: 'Interactive Sorting Visualizer', url: '/visualizer' },
        { type: 'test', title: 'Algorithms Diagnostic Sectional', url: '/tests-a' },
      ],
      concepts: [
        {
          id: 'c-1-1',
          name: 'Master Theorem for Divide-and-Conquer Recurrences',
          domain: 'Algorithms',
          targetMastery: 85,
          estimatedMinutes: 60,
          formulaLatex: 'T(n) = a T(n/b) + f(n), \\quad c_{\\text{crit}} = \\log_b a',
          isCompleted: true,
        },
        {
          id: 'c-1-2',
          name: 'QuickSort In-Place Partitioning & Pivot Invariant',
          domain: 'Algorithms',
          targetMastery: 90,
          estimatedMinutes: 75,
          codeSnippet: {
            language: 'python',
            code: 'def quicksort(arr):\n    if len(arr) <= 1: return arr\n    pivot = arr[len(arr) // 2]\n    return quicksort([x for x in arr if x < pivot]) + [x for x in arr if x == pivot] + quicksort([x for x in arr if x > pivot])',
          },
          isCompleted: true,
        },
      ],
    },
    {
      id: 'mod-w2',
      weekNumber: 2,
      title: 'Week 2: Graph Theory: Shortest Paths & Minimum Spanning Trees',
      description: 'Dijkstra, Bellman-Ford, Kruskal, Prim, and cycle detection in directed graphs.',
      domain: 'Data Structures & Algorithms',
      targetHours: 15,
      actualHoursSpent: 6,
      status: 'IN_PROGRESS',
      recommendedPracticeSlugs: ['course-schedule', 'network-delay-time'],
      resourceLinks: [
        { type: 'visualizer', title: 'Graph Traversal Visualizer', url: '/visualizer' },
        { type: 'flashcard', title: 'Graph Algorithms Flashcards', url: '/revision' },
      ],
      concepts: [
        {
          id: 'c-2-1',
          name: "Dijkstra's Algorithm with Priority Queue",
          domain: 'Algorithms',
          targetMastery: 85,
          estimatedMinutes: 90,
          formulaLatex: 'd[v] = \\min(d[v], d[u] + w(u, v))',
          codeSnippet: {
            language: 'python',
            code: 'import heapq\ndef dijkstra(adj, src):\n    dist = {src: 0}\n    pq = [(0, src)]\n    while pq:\n        d, u = heapq.heappop(pq)\n        if d > dist.get(u, float("inf")): continue\n        for v, w in adj[u]:\n            if dist.get(u, 0) + w < dist.get(v, float("inf")):\n                dist[v] = dist[u] + w\n                heapq.heappush(pq, (dist[v], v))\n    return dist',
          },
          isCompleted: false,
        },
        {
          id: 'c-2-2',
          name: 'Disjoint Set Union (DSU) with Path Compression & Union-by-Rank',
          domain: 'Data Structures',
          targetMastery: 85,
          estimatedMinutes: 70,
          formulaLatex: '\\alpha(n) \\le 4 \\implies O(\\alpha(n)) \\approx O(1)',
          isCompleted: false,
        },
      ],
    },
    {
      id: 'mod-w3',
      weekNumber: 3,
      title: 'Week 3: Operating Systems: Concurrency & Virtual Memory',
      description:
        'CPU scheduling algorithms, semaphores, deadlock avoidance, and TLB page translation.',
      domain: 'Computer Systems',
      targetHours: 15,
      actualHoursSpent: 0,
      status: 'NOT_STARTED',
      recommendedPracticeSlugs: ['process-sync-quiz'],
      resourceLinks: [
        { type: 'ebook', title: 'OS Foundations Chapter 4', url: '/library?tab=ebooks' },
        { type: 'test', title: 'Operating Systems Sectional', url: '/tests-a' },
      ],
      concepts: [
        {
          id: 'c-3-1',
          name: 'Turnaround Time & Waiting Time in Round-Robin CPU Scheduling',
          domain: 'Operating Systems',
          targetMastery: 85,
          estimatedMinutes: 80,
          formulaLatex:
            '\\text{TAT} = \\text{Completion} - \\text{Arrival}, \\quad \\text{WT} = \\text{TAT} - \\text{Burst}',
          isCompleted: false,
        },
        {
          id: 'c-3-2',
          name: "Banker's Deadlock Avoidance Safety Invariant",
          domain: 'Operating Systems',
          targetMastery: 90,
          estimatedMinutes: 85,
          formulaLatex:
            '\\text{Need}[i][j] = \\text{Max}[i][j] - \\text{Allocation}[i][j] \\le \\text{Available}[j]',
          isCompleted: false,
        },
      ],
    },
  ],
}

export const FALLBACK_UPSC_PLAN: CurriculumPlan = {
  id: 'curr-upsc-default',
  userId: 'demo-student',
  title: 'UPSC Civil Services Prelims Master Study Blueprint (Balanced Track)',
  targetExam: 'UPSC_CSE',
  targetDate: new Date(Date.now() + 84 * 86400000).toISOString().split('T')[0],
  weeksRemaining: 12,
  weeklyStudyHours: 20,
  pacingMode: 'BALANCED',
  overallProgress: 32,
  estimatedReadinessScore: 78,
  bufferWeeks: 2,
  notes:
    'Comprehensive General Studies syllabus calibrated to UPSC CSE Prelims: Polity, Modern History, Geography, Economy, and CSAT.',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  modules: [
    {
      id: 'mod-upsc-w1',
      weekNumber: 1,
      title: 'Week 1: Indian Polity & Constitutional Framework',
      description:
        'Master the Preamble, Fundamental Rights (Articles 14-32), DPSPs, and Basic Structure Doctrine.',
      domain: 'Indian Polity & Governance',
      targetHours: 20,
      actualHoursSpent: 16,
      status: 'COMPLETED',
      recommendedPracticeSlugs: ['polity-prelims-quiz'],
      resourceLinks: [
        { type: 'test', title: 'Polity Chapter Diagnostic Mock', url: '/tests-a' },
        { type: 'flashcard', title: 'Constitutional Articles Flashcards', url: '/revision' },
      ],
      concepts: [
        {
          id: 'c-u-1-1',
          name: 'Fundamental Rights vs. Directive Principles: Judicial Balance & Harmonious Construction',
          domain: 'Indian Polity',
          targetMastery: 90,
          estimatedMinutes: 90,
          isCompleted: true,
        },
        {
          id: 'c-u-1-2',
          name: 'Writs Jurisdiction: Supreme Court (Art 32) vs. High Court (Art 226)',
          domain: 'Indian Polity',
          targetMastery: 95,
          estimatedMinutes: 60,
          isCompleted: true,
        },
      ],
    },
    {
      id: 'mod-upsc-w2',
      weekNumber: 2,
      title: 'Week 2: Modern Indian History & National Freedom Struggle',
      description:
        'Chronology of 1857 Revolt to 1947 Independence, Gandhian movements, and Constitutional Reforms (1909, 1919, 1935).',
      domain: 'Modern History',
      targetHours: 20,
      actualHoursSpent: 10,
      status: 'IN_PROGRESS',
      recommendedPracticeSlugs: ['history-gandhian-era'],
      resourceLinks: [
        { type: 'test', title: 'Modern History Sectional Test', url: '/tests-a' },
        { type: 'flashcard', title: 'Freedom Movements Chronology Deck', url: '/revision' },
      ],
      concepts: [
        {
          id: 'c-u-2-1',
          name: 'Gandhian Mass Movements: Non-Cooperation, Civil Disobedience, Quit India',
          domain: 'Modern History',
          targetMastery: 85,
          estimatedMinutes: 90,
          isCompleted: false,
        },
        {
          id: 'c-u-2-2',
          name: 'Government of India Act 1935: Provincial Autonomy & Federal Structure',
          domain: 'Modern History',
          targetMastery: 85,
          estimatedMinutes: 75,
          isCompleted: false,
        },
      ],
    },
    {
      id: 'mod-upsc-w3',
      weekNumber: 3,
      title: 'Week 3: Indian Economy, Macroeconomics & Union Budget',
      description:
        'Monetary policy framework, RBI repo operations, Fiscal Deficit accounting, and inflation targeting.',
      domain: 'Indian Economy',
      targetHours: 20,
      actualHoursSpent: 0,
      status: 'NOT_STARTED',
      recommendedPracticeSlugs: ['economy-budget-quiz'],
      resourceLinks: [
        { type: 'test', title: 'Indian Economy Benchmark Test', url: '/tests-a' },
      ],
      concepts: [
        {
          id: 'c-u-3-1',
          name: 'Fiscal Deficit vs. Primary Deficit Calculations & Debt-to-GDP Ratio',
          domain: 'Indian Economy',
          targetMastery: 90,
          estimatedMinutes: 80,
          isCompleted: false,
        },
        {
          id: 'c-u-3-2',
          name: 'Monetary Policy Committee (MPC) & Liquidity Adjustment Facility (LAF)',
          domain: 'Indian Economy',
          targetMastery: 85,
          estimatedMinutes: 75,
          isCompleted: false,
        },
      ],
    },
  ],
}

export const FALLBACK_SSC_PLAN: CurriculumPlan = {
  id: 'curr-ssc-default',
  userId: 'demo-student',
  title: 'SSC CGL Tier-1 12-Week Comprehensive Sprint Plan',
  targetExam: 'SSC_CGL',
  targetDate: new Date(Date.now() + 84 * 86400000).toISOString().split('T')[0],
  weeksRemaining: 12,
  weeklyStudyHours: 18,
  pacingMode: 'INTENSIVE',
  overallProgress: 35,
  estimatedReadinessScore: 81,
  bufferWeeks: 2,
  notes:
    'Targeted 4-section sprint strictly covering Quantitative Aptitude, Reasoning, General Awareness, and English Comprehension.',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  modules: [
    {
      id: 'mod-ssc-w1',
      weekNumber: 1,
      title: 'Week 1: Quantitative Aptitude Speed Arithmetic & DI',
      description:
        'Percentage shortcuts, Profit & Loss successive discounts, and Time & Work efficiency ratios.',
      domain: 'Quantitative Aptitude',
      targetHours: 18,
      actualHoursSpent: 18,
      status: 'COMPLETED',
      recommendedPracticeSlugs: ['quant-arithmetic-speed'],
      resourceLinks: [
        { type: 'test', title: 'Quantitative Speed Sectional', url: '/tests-a' },
      ],
      concepts: [
        {
          id: 'c-s-1-1',
          name: 'Time, Speed & Distance: Relative Speed & Train Crossing Formulas',
          domain: 'Quantitative Aptitude',
          targetMastery: 90,
          estimatedMinutes: 60,
          isCompleted: true,
        },
        {
          id: 'c-s-1-2',
          name: 'Compound Interest 2-Year & 3-Year Difference Shortcut Tricks',
          domain: 'Quantitative Aptitude',
          targetMastery: 95,
          estimatedMinutes: 50,
          isCompleted: true,
        },
      ],
    },
    {
      id: 'mod-ssc-w2',
      weekNumber: 2,
      title: 'Week 2: General Intelligence & Logical Reasoning',
      description:
        'Syllogism Complementary Pairs, Seating Arrangements, Coding-Decoding, and Number Analogy.',
      domain: 'Reasoning',
      targetHours: 18,
      actualHoursSpent: 9,
      status: 'IN_PROGRESS',
      recommendedPracticeSlugs: ['reasoning-syllogisms'],
      resourceLinks: [
        { type: 'test', title: 'Reasoning Speed Challenge', url: '/tests-a' },
      ],
      concepts: [
        {
          id: 'c-s-2-1',
          name: 'Syllogism Either-Or Complementary Pair Invariants',
          domain: 'Reasoning',
          targetMastery: 90,
          estimatedMinutes: 60,
          isCompleted: true,
        },
        {
          id: 'c-s-2-2',
          name: 'Circular Seating Arrangement with Facing Inwards/Outwards',
          domain: 'Reasoning',
          targetMastery: 85,
          estimatedMinutes: 75,
          isCompleted: false,
        },
      ],
    },
  ],
}

export function getFallbackPlanForExam(
  targetExam?: string,
  isTechTrack?: boolean
): CurriculumPlan {
  const exam = (targetExam || '').toLowerCase()
  if (
    exam.includes('ssc') ||
    exam.includes('cgl') ||
    exam.includes('rrb') ||
    exam.includes('railway') ||
    exam.includes('bank')
  ) {
    return FALLBACK_SSC_PLAN
  }
  if (isTechTrack === false || exam.includes('upsc') || exam.includes('civil') || exam.includes('nda') || exam.includes('neet') || exam.includes('cuet')) {
    return FALLBACK_UPSC_PLAN
  }
  return FALLBACK_DEMO_PLAN
}

export const curriculumService = {
  getPlan: async (
    targetExam?: string,
    isTechTrack?: boolean
  ): Promise<{ status: string; data: { plan: CurriculumPlan } }> => {
    try {
      const res = await fetchApi('/curriculum/plan')
      if (res?.data?.plan) return res
      return { status: 'success', data: { plan: getFallbackPlanForExam(targetExam, isTechTrack) } }
    } catch {
      return { status: 'success', data: { plan: getFallbackPlanForExam(targetExam, isTechTrack) } }
    }
  },

  generatePlan: async (
    input: GenerateCurriculumInput
  ): Promise<{ status: string; data: { plan: CurriculumPlan } }> => {
    try {
      return await fetchApi('/curriculum/generate', {
        method: 'POST',
        body: JSON.stringify(input),
      })
    } catch {
      const basePlan = getFallbackPlanForExam(input.targetExam)
      const generated: CurriculumPlan = {
        ...basePlan,
        id: `curr-${Date.now()}`,
        targetExam: input.targetExam,
        targetDate: input.targetDate,
        weeklyStudyHours: input.weeklyStudyHours,
        pacingMode:
          input.weeklyStudyHours >= 22
            ? 'INTENSIVE'
            : input.weeklyStudyHours >= 12
              ? 'BALANCED'
              : 'STEADY',
        overallProgress: 0,
      }
      return { status: 'success', data: { plan: generated } }
    }
  },

  recalibratePlan: async (
    recentAccuracyPercent: number,
    weeklyStudyHoursActual?: number
  ): Promise<{ status: string; data: { plan: CurriculumPlan } }> => {
    try {
      return await fetchApi('/curriculum/recalibrate', {
        method: 'POST',
        body: JSON.stringify({ recentAccuracyPercent, weeklyStudyHoursActual }),
      })
    } catch {
      const delta = (recentAccuracyPercent - 65) * 0.25
      const updated: CurriculumPlan = {
        ...FALLBACK_DEMO_PLAN,
        estimatedReadinessScore: Math.min(
          99,
          Math.max(10, Math.round(FALLBACK_DEMO_PLAN.estimatedReadinessScore + delta))
        ),
        recalibratedAt: new Date().toISOString(),
        notes:
          recentAccuracyPercent >= 85
            ? `Recalibrated: Outstanding progress! Accuracy at ${recentAccuracyPercent}%. Pacing accelerated.`
            : `Recalibrated: Pacing alert! Recent accuracy at ${recentAccuracyPercent}%. Buffer reviews adjusted.`,
      }
      return { status: 'success', data: { plan: updated } }
    }
  },

  toggleConcept: async (
    moduleId: string,
    conceptId: string
  ): Promise<{ status: string; data: { plan: CurriculumPlan } }> => {
    try {
      return await fetchApi(`/curriculum/modules/${moduleId}/concepts/${conceptId}/toggle`, {
        method: 'POST',
      })
    } catch {
      const updatedPlan = JSON.parse(JSON.stringify(FALLBACK_DEMO_PLAN)) as CurriculumPlan
      const mod = updatedPlan.modules.find(m => m.id === moduleId)
      if (mod) {
        const c = mod.concepts.find(con => con.id === conceptId)
        if (c) c.isCompleted = !c.isCompleted
      }
      return { status: 'success', data: { plan: updatedPlan } }
    }
  },
}
