/**
 * GrowthEngineService
 *
 * Centralized user growth, motivation, and retention engine:
 *  - XP award system with level-up logic
 *  - Streak management (check, update, maintain)
 *  - Achievement trigger engine (event-driven unlocking)
 *  - Level progress tracking
 *  - Daily goal tracking
 *
 * Level formula: level = floor(sqrt(xp / 100))
 * This gives a logarithmic growth curve:
 *  Level 1: 100 XP, Level 2: 400 XP, Level 5: 2500 XP, Level 10: 10000 XP
 */

import { unresolvedAnswer } from './assessmentPolicy'
import { prisma } from '../prismaClient'
import logger from '../utils/logger'

// ─── Types ───────────────────────────────────────────────────────────────────

export type XPReason =
  | 'test_completed'
  | 'test_passed'
  | 'perfect_score'
  | 'daily_goal_met'
  | 'streak_milestone'
  | 'achievement_unlocked'
  | 'first_test'
  | 'practice_session'

export interface XPAwardResult {
  xpAwarded: number
  totalXP: number
  previousLevel: number
  newLevel: number
  leveledUp: boolean
  nextLevelXP: number
  progressToNextLevel: number // 0-100%
}

export interface StreakResult {
  currentStreak: number
  longestStreak: number
  streakMaintained: boolean
  streakBroken: boolean
  milestoneReached: number | null // e.g., 7, 30, 100
}

export interface LevelProgress {
  level: number
  currentXP: number
  xpForCurrentLevel: number
  xpForNextLevel: number
  progressPercent: number
  xpNeeded: number
}

export interface AchievementDefinition {
  id: string
  name: string
  description: string
  icon: string
  condition: (stats: UserStats) => boolean
}

export interface UserStats {
  totalTestsCompleted: number
  totalTestsPassed: number
  perfectScores: number
  currentStreak: number
  longestStreak: number
  totalXP: number
  level: number
  totalQuestionsAnswered: number
  totalCorrectAnswers: number
  overallAccuracy: number
  topicsMastered: number
}

// ─── XP Configuration ────────────────────────────────────────────────────────

const XP_REWARDS: Record<XPReason, number> = {
  test_completed: 10,
  test_passed: 25,
  perfect_score: 50,
  daily_goal_met: 15,
  streak_milestone: 30,
  achievement_unlocked: 20,
  first_test: 25,
  practice_session: 5,
}

const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100, 365]

// ─── Achievement Definitions ─────────────────────────────────────────────────

const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first_test',
    name: 'First Step',
    description: 'Complete your first test',
    icon: '🎯',
    condition: s => s.totalTestsCompleted >= 1,
  },
  {
    id: 'ten_tests',
    name: 'Test Warrior',
    description: 'Complete 10 tests',
    icon: '⚔️',
    condition: s => s.totalTestsCompleted >= 10,
  },
  {
    id: 'fifty_tests',
    name: 'Test Master',
    description: 'Complete 50 tests',
    icon: '🏆',
    condition: s => s.totalTestsCompleted >= 50,
  },
  {
    id: 'hundred_tests',
    name: 'Century Champion',
    description: 'Complete 100 tests',
    icon: '💯',
    condition: s => s.totalTestsCompleted >= 100,
  },
  {
    id: 'first_perfect',
    name: 'Flawless Victory',
    description: 'Score 100% on a test',
    icon: '⭐',
    condition: s => s.perfectScores >= 1,
  },
  {
    id: 'streak_7',
    name: 'Week Warrior',
    description: 'Maintain a 7-day streak',
    icon: '🔥',
    condition: s => s.longestStreak >= 7,
  },
  {
    id: 'streak_30',
    name: 'Monthly Machine',
    description: 'Maintain a 30-day streak',
    icon: '🌟',
    condition: s => s.longestStreak >= 30,
  },
  {
    id: 'streak_100',
    name: 'Unstoppable',
    description: 'Maintain a 100-day streak',
    icon: '🚀',
    condition: s => s.longestStreak >= 100,
  },
  {
    id: 'accuracy_80',
    name: 'Sharp Shooter',
    description: 'Achieve 80%+ overall accuracy',
    icon: '🎯',
    condition: s => s.overallAccuracy >= 80 && s.totalQuestionsAnswered >= 50,
  },
  {
    id: 'level_5',
    name: 'Rising Star',
    description: 'Reach Level 5',
    icon: '✨',
    condition: s => s.level >= 5,
  },
  {
    id: 'level_10',
    name: 'Knowledge Knight',
    description: 'Reach Level 10',
    icon: '🛡️',
    condition: s => s.level >= 10,
  },
  {
    id: 'topic_master_5',
    name: 'Multi-Disciplinary',
    description: 'Master 5 different topics',
    icon: '📚',
    condition: s => s.topicsMastered >= 5,
  },
  {
    id: 'thousand_questions',
    name: 'Question Crusher',
    description: 'Answer 1000 questions',
    icon: '💪',
    condition: s => s.totalQuestionsAnswered >= 1000,
  },
]

// ─── Service ─────────────────────────────────────────────────────────────────

export class GrowthEngineService {
  /**
   * Award XP to a user with automatic level-up check.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async awardXP(userId: string, reason: XPReason, txParam?: any): Promise<XPAwardResult | null> {
    const db = txParam ?? prisma
    // eslint-disable-next-line security/detect-object-injection
    const amount = XP_REWARDS[reason]
    if (!amount) return null

    try {
      // If we are already in a transaction, just use it without nested $transaction
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const performUpdate = async (tx: any) => {
        // Atomically increment XP to prevent lost-update anomalies under concurrent calls
        const updated = await tx.user.update({
          where: { id: userId },
          data: { xp: { increment: amount } },
          select: { xp: true, level: true },
        })

        if (!updated) {
          throw new Error('User not found')
        }

        const previousLevel = updated.level
        const newTotalXP = updated.xp
        const newLevel = this.calculateLevel(newTotalXP)
        const leveledUp = newLevel > previousLevel

        // Update level if it changed
        if (leveledUp) {
          await tx.user.update({
            where: { id: userId },
            data: { level: newLevel },
          })
          logger.info(`[GrowthEngine] User ${userId} leveled up: ${previousLevel} → ${newLevel}`)
        }

        const nextLevelXP = this.xpForLevel(newLevel + 1)
        const currentLevelXP = this.xpForLevel(newLevel)
        const progressToNextLevel =
          nextLevelXP > currentLevelXP
            ? Math.round(((newTotalXP - currentLevelXP) / (nextLevelXP - currentLevelXP)) * 100)
            : 100

        return {
          xpAwarded: amount,
          totalXP: newTotalXP,
          previousLevel,
          newLevel,
          leveledUp,
          nextLevelXP,
          progressToNextLevel,
        }
      }

      if (txParam) {
        return await performUpdate(txParam)
      } else {
        return await db.$transaction(performUpdate, { isolationLevel: 'ReadCommitted' })
      }
    } catch (error) {
      logger.error(
        '[GrowthEngineService] Failed to award XP',
        error instanceof Error ? error : new Error(String(error))
      )
      return null
    }
  }

  /**
   * Check and update user's streak.
   * Should be called when user completes any learning activity.
   */
  async checkAndUpdateStreak(userId: string): Promise<StreakResult> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        streak: true,
        longestStreak: true,
        lastActive: true,
      },
    })

    if (!user) {
      throw new Error('User not found')
    }

    const now = new Date()
    const computeStreakState = (
      currentStreak: number,
      currentLongest: number,
      lastActive: Date | null | undefined
    ) => {
      const today = this.getDateString(now)
      const lastActiveDate = this.getDateString(lastActive)
      let streakMaintained = false
      let streakBroken = false
      let newStreak = currentStreak

      if (today === lastActiveDate) {
        streakMaintained = true
      } else {
        const yesterday = new Date(now)
        yesterday.setUTCDate(yesterday.getUTCDate() - 1)
        const yesterdayStr = this.getDateString(yesterday)

        if (lastActiveDate === yesterdayStr) {
          newStreak = currentStreak + 1
          streakMaintained = true
        } else {
          if (currentStreak > 0) {
            streakBroken = true
          }
          newStreak = 1
        }
      }

      const newLongestStreak = Math.max(currentLongest, newStreak)
      let milestoneReached: number | null = null
      for (const milestone of STREAK_MILESTONES) {
        if (newStreak === milestone && currentStreak < milestone) {
          milestoneReached = milestone
          break
        }
      }
      return { streakMaintained, streakBroken, newStreak, newLongestStreak, milestoneReached }
    }

    let state = computeStreakState(user.streak, user.longestStreak, user.lastActive)
    if (state.streakBroken) {
      logger.info(`[GrowthEngine] Streak broken for user ${userId} (was ${user.streak})`)
    }

    // Update user with optimistic locking to prevent race conditions.
    // Always re-read lastActive and recompute state on retry so concurrent
    // calls on the same day never double-increment the streak.
    let updateResult = { count: 0 }
    let retries = 0
    const maxRetries = 3

    while (retries < maxRetries) {
      if (retries > 0 && this.getDateString(now) === this.getDateString(user.lastActive)) {
        // Another concurrent request already advanced/recorded today's activity; do not overwrite lastActive backwards.
        return {
          currentStreak: user.streak,
          longestStreak: user.longestStreak,
          streakMaintained: true,
          streakBroken: false,
          milestoneReached: null,
        }
      }
      updateResult = await prisma.user.updateMany({
        where: {
          id: userId,
          streak: user.streak,
          ...(user.lastActive ? { lastActive: user.lastActive } : {}),
        },
        data: {
          streak: state.newStreak,
          longestStreak: state.newLongestStreak,
          lastActive: now,
        },
      })
      if (updateResult.count > 0) break

      const refreshed = await prisma.user.findUnique({
        where: { id: userId },
        select: { streak: true, longestStreak: true, lastActive: true },
      })
      if (!refreshed) {
        throw new Error('User not found')
      }
      user.streak = refreshed.streak
      user.longestStreak = refreshed.longestStreak
      user.lastActive = refreshed.lastActive
      state = computeStreakState(user.streak, user.longestStreak, user.lastActive)
      retries++
    }

    if (updateResult.count === 0) {
      const updatedToday = this.getDateString(now) === this.getDateString(user.lastActive)
      return {
        currentStreak: user.streak,
        longestStreak: user.longestStreak,
        streakMaintained: updatedToday,
        streakBroken: false,
        milestoneReached: null,
      }
    }

    if (state.milestoneReached) {
      await this.awardXP(userId, 'streak_milestone')
      logger.info(`[GrowthEngine] Streak milestone ${state.milestoneReached} for user ${userId}`)
    }

    return {
      currentStreak: state.newStreak,
      longestStreak: state.newLongestStreak,
      streakMaintained: state.streakMaintained,
      streakBroken: state.streakBroken,
      milestoneReached: state.milestoneReached,
    }
  }

  /**
   * Check and unlock achievements based on current user stats.
   * Returns newly unlocked achievements.
   */
  async checkAchievements(
    userId: string
  ): Promise<{ id: string; name: string; description: string; icon: string }[]> {
    const stats = await this.getUserStats(userId)
    const existing = await prisma.userAchievement.findMany({
      where: { userId },
      select: { achievementId: true },
    })
    const existingIds = new Set(existing.map((a: { achievementId: string }) => a.achievementId))

    const newlyUnlocked: { id: string; name: string; description: string; icon: string }[] = []

    for (const achievement of ACHIEVEMENTS) {
      if (existingIds.has(achievement.id)) continue

      try {
        if (achievement.condition(stats)) {
          await prisma.userAchievement.create({
            data: {
              userId,
              achievementId: achievement.id,
              name: achievement.name,
              description: achievement.description,
              icon: achievement.icon,
            },
          })

          newlyUnlocked.push({
            id: achievement.id,
            name: achievement.name,
            description: achievement.description,
            icon: achievement.icon,
          })

          // Award XP for unlocking
          await this.awardXP(userId, 'achievement_unlocked')

          logger.info(`[GrowthEngine] Achievement unlocked: ${achievement.name} for user ${userId}`)
        }
      } catch (error) {
        // Unique constraint violation = already unlocked (race condition safe)
        const isDuplicate =
          (error as { code?: string } | null)?.code === 'P2002' ||
          (error instanceof Error && error.message.includes('Unique constraint'))
        if (!isDuplicate) {
          const errMsg = error instanceof Error ? error.message : String(error)
          logger.error(
            `[GrowthEngine] Achievement check error: achievementId=${achievement.id} userId=${userId} error=${errMsg}`
          )
        }
      }
    }

    return newlyUnlocked
  }

  /**
   * Get level progress details for a user.
   */
  async getLevelProgress(userId: string): Promise<LevelProgress> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { xp: true, level: true },
    })

    if (!user) {
      throw new Error('User not found')
    }

    const currentLevelXP = this.xpForLevel(user.level)
    const nextLevelXP = this.xpForLevel(user.level + 1)
    const xpNeeded = nextLevelXP - user.xp
    const progressPercent =
      nextLevelXP > currentLevelXP
        ? Math.round(((user.xp - currentLevelXP) / (nextLevelXP - currentLevelXP)) * 100)
        : 100

    return {
      level: user.level,
      currentXP: user.xp,
      xpForCurrentLevel: currentLevelXP,
      xpForNextLevel: nextLevelXP,
      progressPercent: Math.max(0, Math.min(100, progressPercent)),
      xpNeeded: Math.max(0, xpNeeded),
    }
  }

  /**
   * Update daily goal progress.
   */
  async updateDailyGoal(
    userId: string,
    minutesCompleted: number
  ): Promise<{ completed: boolean; targetMinutes: number; completedMinutes: number }> {
    const safeMinutes = Number.isFinite(minutesCompleted)
      ? Math.min(1440, Math.max(0, Math.floor(minutesCompleted)))
      : 0
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)

    const existing = await prisma.dailyGoal.findUnique({
      where: { userId_date: { userId, date: today } },
    })

    if (existing) {
      const newCompleted = existing.completedMinutes + safeMinutes
      const isComplete = newCompleted >= existing.targetMinutes
      const wasComplete = existing.completed

      await prisma.dailyGoal.update({
        where: { id: existing.id },
        data: {
          completedMinutes: newCompleted,
          completed: isComplete,
        },
      })

      // Award XP if goal just completed
      if (isComplete && !wasComplete) {
        await this.awardXP(userId, 'daily_goal_met')
      }

      return {
        completed: isComplete,
        targetMinutes: existing.targetMinutes,
        completedMinutes: newCompleted,
      }
    } else {
      // Create today's goal
      const userPref = await prisma.userExamPreference.findUnique({
        where: { userId },
        select: { dailyGoal: true },
      })
      const targetMinutes = (userPref?.dailyGoal ?? 10) * 3 // Convert question goal to minutes estimate

      const isComplete = safeMinutes >= targetMinutes
      await prisma.dailyGoal.create({
        data: {
          userId,
          date: today,
          targetMinutes,
          completedMinutes: safeMinutes,
          completed: isComplete,
        },
      })

      if (isComplete) {
        await this.awardXP(userId, 'daily_goal_met')
      }

      return {
        completed: isComplete,
        targetMinutes,
        completedMinutes: safeMinutes,
      }
    }
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────────

  /**
   * Calculate level from XP.
   * Formula: level = floor(sqrt(xp / 100))
   * Level 1 starts at 100 XP.
   */
  private calculateLevel(xp: number): number {
    if (!Number.isFinite(xp) || xp <= 0) return 1
    return Math.max(1, Math.floor(Math.sqrt(xp / 100)))
  }

  /**
   * Calculate XP required for a given level.
   */
  private xpForLevel(level: number): number {
    if (!Number.isFinite(level) || level <= 1) return 100
    return level * level * 100
  }

  private getDateString(date: Date | null | undefined): string {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return ''
    }
    return date.toISOString().split('T')[0]
  }

  /**
   * Gather all stats needed for achievement evaluation using aggregation queries.
   */
  private async getUserStats(userId: string): Promise<UserStats> {
    const [user, totalTests, passedTests, perfectScores, questionStats, topicsMastered] =
      await Promise.all([
        prisma.user.findUnique({
          where: { id: userId },
          select: {
            xp: true,
            level: true,
            streak: true,
            longestStreak: true,
          },
        }),
        prisma.testResult.count({
          where: { userId, status: 'COMPLETED' },
        }),
        prisma.testResult.count({
          where: {
            userId,
            status: 'COMPLETED',
            passed: true,
            attemptAnswers: { none: unresolvedAnswer },
          },
        }),
        prisma.testResult.count({
          where: {
            userId,
            status: 'COMPLETED',
            percentage: { gte: 100 },
            attemptAnswers: { none: unresolvedAnswer },
          },
        }),
        prisma.$queryRaw<[{ totalQuestions: bigint; totalCorrect: bigint }]>`
          SELECT
            COUNT(*)::bigint AS "totalQuestions",
            COALESCE(SUM(CASE WHEN taa."isCorrect" = true THEN 1 ELSE 0 END), 0)::bigint AS "totalCorrect"
          FROM "test_results" tr
          JOIN "test_attempt_answers" taa ON taa."testResultId" = tr.id
          WHERE tr."userId" = ${userId} AND tr.status = 'COMPLETED'
        `.then(
          (rows: Array<{ totalQuestions: bigint; totalCorrect: bigint }>) =>
            rows[0] ?? { totalQuestions: BigInt(0), totalCorrect: BigInt(0) }
        ),
        prisma.topicPerformance.count({
          where: { userId, strengthLevel: 'mastered' },
        }),
      ])

    const totalQuestions = Number(questionStats.totalQuestions)
    const totalCorrect = Number(questionStats.totalCorrect)

    return {
      totalTestsCompleted: totalTests,
      totalTestsPassed: passedTests,
      perfectScores,
      currentStreak: user?.streak ?? 0,
      longestStreak: user?.longestStreak ?? 0,
      totalXP: user?.xp ?? 0,
      level: user?.level ?? 1,
      totalQuestionsAnswered: totalQuestions,
      totalCorrectAnswers: totalCorrect,
      overallAccuracy: totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0,
      topicsMastered,
    }
  }
}

export const growthEngineService = new GrowthEngineService()
