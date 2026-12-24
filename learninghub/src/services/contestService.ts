import { fetchApi } from '../utils/api'

export interface Contest {
  contest_id: string
  title: string
  description?: string
  start_time: string
  end_time: string
  duration?: number
  status: 'upcoming' | 'active' | 'completed'
  participants: number
  problem_count: number
  is_registered?: boolean
  prize?: string
  difficulty?: 'easy' | 'medium' | 'hard' | 'expert'
}

export interface ContestProblem {
  id: string
  title: string
  difficulty: 'easy' | 'medium' | 'hard'
  points: number
  solved: boolean
  submissions: number
}

export interface ContestLeaderboardEntry {
  rank: number
  user: string
  score: number
  problems_solved: number
  finish_time: string | null
}

export interface ContestResult {
  contestId: string
  rank: number
  score: number
  time: number
  solved: number
}

export const FALLBACK_CONTESTS: Contest[] = [
  {
    contest_id: 'contest-upsc-prelims-mega',
    title: 'UPSC Prelims GS-1 All-India Open Mega Mock',
    description:
      'Simulated national preliminary examination with all-India ranking, strict negative marking (-0.66), and speed analysis.',
    start_time: new Date(Date.now() - 3600 * 1000).toISOString(),
    end_time: new Date(Date.now() + 7200 * 1000).toISOString(),
    duration: 120,
    status: 'active',
    participants: 18450,
    problem_count: 100,
    difficulty: 'hard',
    prize: 'Top 100 National Certificate + Mentorship',
  },
  {
    contest_id: 'contest-ssc-cgl-national',
    title: 'SSC CGL Tier-1 National Speed & Accuracy Championship',
    description:
      '60-minute 100-question championship covering Reasoning, GA, Quant, and English with live percentile leaderboard.',
    start_time: new Date(Date.now() - 1800 * 1000).toISOString(),
    end_time: new Date(Date.now() + 1800 * 1000).toISOString(),
    duration: 60,
    status: 'active',
    participants: 24300,
    problem_count: 100,
    difficulty: 'medium',
    prize: 'National Rank Badge & Pro Subscription',
  },
  {
    contest_id: 'contest-ibps-po-live',
    title: 'IBPS / SBI PO Prelims All-India Live Ranking Contest',
    description:
      'Section-timed speed test replicating the actual Bank PO interface with instant rank prediction.',
    start_time: new Date(Date.now() + 86400 * 1000).toISOString(),
    end_time: new Date(Date.now() + 90000 * 1000).toISOString(),
    duration: 60,
    status: 'upcoming',
    participants: 12900,
    problem_count: 100,
    difficulty: 'hard',
    prize: 'All-India Rank Certificate',
  },
  {
    contest_id: 'contest-neet-grand',
    title: 'NEET UG All-India Diagnostic Grand Contest',
    description:
      '720-mark national mock test covering Physics, Chemistry, and Biology with AIR ranking and college cutoffs.',
    start_time: new Date(Date.now() + 172800 * 1000).toISOString(),
    end_time: new Date(Date.now() + 184800 * 1000).toISOString(),
    duration: 200,
    status: 'upcoming',
    participants: 31200,
    problem_count: 180,
    difficulty: 'hard',
    prize: 'All-India Medical Rank & Detailed Analysis',
  },
  {
    contest_id: 'contest-swe-algo-weekly',
    title: 'Weekly Algorithmic & Data Structures Duel #42',
    description:
      '4 challenging algorithmic problems covering graphs, dynamic programming, and optimization.',
    start_time: new Date(Date.now() - 3600 * 1000).toISOString(),
    end_time: new Date(Date.now() + 1800 * 1000).toISOString(),
    duration: 90,
    status: 'active',
    participants: 4120,
    problem_count: 4,
    difficulty: 'hard',
    prize: 'Rating Boost & Badges',
  },
  {
    contest_id: 'contest-sys-arch-hack',
    title: 'Distributed Systems & Microservices Hack',
    description:
      'Architectural design challenge focusing on fault tolerance, caching, and scalability.',
    start_time: new Date(Date.now() + 86400 * 1000).toISOString(),
    end_time: new Date(Date.now() + 93600 * 1000).toISOString(),
    duration: 120,
    status: 'upcoming',
    participants: 1840,
    problem_count: 3,
    difficulty: 'expert',
    prize: 'Tech Leaderboard Recognition',
  },
]

export const contestService = {
  getContests: (isTechTrack?: boolean) =>
    fetchApi('/contests')
      .then(res => {
        const raw = res.data || []
        const list: Contest[] = raw.length > 0 ? raw : FALLBACK_CONTESTS
        if (isTechTrack === false) {
          return {
            status: 'success',
            data: list.filter(
              c =>
                !c.contest_id.startsWith('contest-swe') &&
                !c.contest_id.startsWith('contest-sys')
            ),
          }
        }
        return {
          status: 'success',
          data: list,
        }
      })
      .catch(() => {
        const list =
          isTechTrack === false
            ? FALLBACK_CONTESTS.filter(
                c =>
                  !c.contest_id.startsWith('contest-swe') &&
                  !c.contest_id.startsWith('contest-sys')
              )
            : FALLBACK_CONTESTS
        return {
          status: 'success',
          data: list,
        }
      }) as Promise<{
      status: string
      data: Contest[]
    }>,

  getLeaderboard: (id: string) =>
    fetchApi(`/contests/${id}/leaderboard`) as Promise<{
      status: string
      data: ContestLeaderboardEntry[]
    }>,

  getContestResults: (id: string) =>
    fetchApi(id === 'global' ? '/contests/user/history' : `/contests/${id}/results`) as Promise<{
      status: string
      data: ContestResult[]
    }>,

  participate: (id: string) =>
    fetchApi(`/contests/${id}/register`, {
      method: 'POST',
      body: JSON.stringify({ contestId: id }),
    }) as Promise<{ status: string; data: { registered: boolean } }>,

  submitSolution: (id: string, problemId: string, solution: string) =>
    fetchApi('/contests/submit', {
      method: 'POST',
      body: JSON.stringify({ contestId: id, problem_id: problemId, solution }),
    }) as Promise<{ status: string; data: { accepted: boolean; score: number } }>,
}
