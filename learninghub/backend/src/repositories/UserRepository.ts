import { PrismaClient, User, Prisma, UserRole } from '@prisma/client'
import { BaseRepository, QueryParams, PaginatedResult, TxClient } from './BaseRepository'

export interface CreateUserInput {
  email: string
  password: string
  username?: string
  role?: UserRole
  avatar?: string
  bio?: string
  location?: string
  website?: string
}

export interface UpdateUserInput {
  email?: string
  password?: string
  username?: string
  role?: UserRole
  avatar?: string
  bio?: string
  location?: string
  website?: string
  dateOfBirth?: Date
  timezone?: string
  preferredLanguage?: string
  xp?: number
  level?: number
  streak?: number
  longestStreak?: number
  lastActive?: Date
  lastLoginAt?: Date
  loginCount?: number
  failedLogins?: number
  lockedUntil?: Date | null
  emailVerified?: boolean
  emailVerifiedAt?: Date
  mfaEnabled?: boolean
  mfaSecret?: string | null
}

export interface UserFilters {
  role?: UserRole
  emailVerified?: boolean
  search?: string
  createdAfter?: Date
  createdBefore?: Date
  isActive?: boolean
}

// Summary type for user listings (partial fields)
export interface UserSummary {
  id: string
  email: string
  username: string | null
  role: UserRole
  avatar: string | null
  xp: number
  level: number
  streak: number
  lastActive: Date
  createdAt: Date
  emailVerified: boolean
  lockedUntil: Date | null
}

export class UserRepository extends BaseRepository<User, CreateUserInput, UpdateUserInput> {
  async findById(id: string, includeRelations = false): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: includeRelations
        ? {
            topicPerformances: true,
            achievements: true,
            questionBookmarks: true,
            sessions: { where: { isRevoked: false } },
          }
        : undefined,
    })
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: {
        email: email.toLowerCase().trim(),
        deletedAt: null,
      },
    })
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: {
        username: { equals: username, mode: 'insensitive' },
        deletedAt: null,
      },
    })
  }

  async findManyList(
    params: QueryParams & UserFilters = {}
  ): Promise<PaginatedResult<UserSummary>> {
    const { page, limit, skip } = this.buildPaginationParams(params)

    const andConditions: Prisma.UserWhereInput[] = []
    if (params.search) {
      andConditions.push({
        OR: [
          { email: { contains: params.search, mode: 'insensitive' } },
          { username: { contains: params.search, mode: 'insensitive' } },
        ],
      })
    }
    if (params.isActive === true) {
      andConditions.push({
        OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }],
      })
    }

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(params.role && { role: params.role }),
      ...(params.emailVerified !== undefined && {
        emailVerified: params.emailVerified,
      }),
      ...(params.createdAfter && { createdAt: { gte: params.createdAfter } }),
      ...(params.createdBefore && { createdAt: { lte: params.createdBefore } }),
      ...(params.isActive === false && { lockedUntil: { gt: new Date() } }),
      ...(andConditions.length > 0 && { AND: andConditions }),
    }

    const [total, data] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: this.buildOrderBy(params.sortBy, params.sortOrder),
        select: {
          id: true,
          email: true,
          username: true,
          role: true,
          avatar: true,
          xp: true,
          level: true,
          streak: true,
          lastActive: true,
          createdAt: true,
          emailVerified: true,
          lockedUntil: true,
        },
      }),
    ])

    return this.buildPaginatedResponse(data, total, page, limit)
  }

  async create(data: CreateUserInput, tx?: PrismaClient): Promise<User> {
    const prisma = this.getPrismaInstance(tx)
    return prisma.user.create({
      data: {
        ...data,
        email: data.email.toLowerCase().trim(),
      },
    })
  }

  async update(id: string, data: UpdateUserInput, tx?: PrismaClient): Promise<User> {
    const prisma = this.getPrismaInstance(tx)
    return prisma.user.update({
      where: { id },
      data: {
        ...data,
        ...(data.email && { email: data.email.toLowerCase().trim() }),
        updatedAt: new Date(),
      },
    })
  }

  async delete(id: string, tx?: PrismaClient): Promise<void> {
    const prisma = this.getPrismaInstance(tx)
    await prisma.user.delete({ where: { id } })
  }

  async softDelete(id: string, tx?: PrismaClient): Promise<void> {
    const prisma = this.getPrismaInstance(tx)
    await prisma.user.update({
      where: { id },
      data: { deletedAt: new Date(), updatedAt: new Date() },
    })
  }

  async restore(id: string, tx?: PrismaClient): Promise<void> {
    const prisma = this.getPrismaInstance(tx)
    await prisma.user.update({
      where: { id },
      data: { deletedAt: null, updatedAt: new Date() },
    })
  }

  async incrementLoginCount(id: string, tx?: PrismaClient): Promise<void> {
    const prisma = this.getPrismaInstance(tx)
    await prisma.user.update({
      where: { id },
      data: {
        loginCount: { increment: 1 },
        lastLoginAt: new Date(),
        lastActive: new Date(),
        failedLogins: 0,
        lockedUntil: null,
      },
    })
  }

  async incrementFailedLogins(id: string, tx?: TxClient): Promise<User> {
    const maxFailedAttempts = 5
    const lockoutDuration = 30 * 60 * 1000 // 30 minutes
    const run = async (client: TxClient | Prisma.TransactionClient): Promise<User> => {
      const now = new Date()
      // Reset stale expired lockouts atomically before incrementing.
      await client.user.updateMany({
        where: { id, lockedUntil: { lte: now } },
        data: { failedLogins: 0, lockedUntil: null },
      })
      const updated = await client.user.update({
        where: { id },
        data: { failedLogins: { increment: 1 } },
      })
      if (updated.failedLogins >= maxFailedAttempts) {
        return client.user.update({
          where: { id },
          data: { lockedUntil: new Date(now.getTime() + lockoutDuration) },
        })
      }
      return updated
    }
    return tx ? run(tx) : this.prisma.$transaction(trx => run(trx))
  }

  async updateStreak(id: string, newStreak: number, tx?: TxClient): Promise<void> {
    const run = async (client: TxClient | Prisma.TransactionClient): Promise<void> => {
      await client.user.update({
        where: { id },
        data: {
          streak: newStreak,
          lastActive: new Date(),
        },
      })
      // Atomic compare-and-raise prevents concurrent calls from lowering longestStreak.
      await client.user.updateMany({
        where: { id, longestStreak: { lt: newStreak } },
        data: { longestStreak: newStreak },
      })
    }
    if (tx) {
      await run(tx)
    } else {
      await this.prisma.$transaction(trx => run(trx))
    }
  }

  async addXp(id: string, xp: number, tx?: TxClient): Promise<{ newXp: number; newLevel: number }> {
    // CANONICAL LEVEL FORMULA (mirrors GrowthEngineService.calculateLevel):
    // level = max(1, floor(sqrt(xp / 100))). L1=100XP, L2=400XP, L5=2500XP.
    const run = async (
      client: TxClient | Prisma.TransactionClient
    ): Promise<{ newXp: number; newLevel: number }> => {
      const updated = await client.user.update({
        where: { id },
        data: { xp: { increment: xp } },
        select: { xp: true, level: true },
      })
      const newXp = updated.xp
      const newLevel = Math.max(1, Math.floor(Math.sqrt(Math.max(0, newXp) / 100)))
      if (newLevel !== updated.level) {
        await client.user.update({
          where: { id },
          data: { level: newLevel },
        })
      }
      return { newXp, newLevel }
    }
    return tx ? run(tx) : this.prisma.$transaction(trx => run(trx))
  }

  async isEmailTaken(email: string, excludeUserId?: string): Promise<boolean> {
    const where: Prisma.UserWhereInput = {
      email: email.toLowerCase().trim(),
      deletedAt: null,
      ...(excludeUserId && { id: { not: excludeUserId } }),
    }

    const count = await this.prisma.user.count({ where })
    return count > 0
  }

  async isUsernameTaken(username: string, excludeUserId?: string): Promise<boolean> {
    const where: Prisma.UserWhereInput = {
      username: { equals: username, mode: 'insensitive' },
      deletedAt: null,
      ...(excludeUserId && { id: { not: excludeUserId } }),
    }

    const count = await this.prisma.user.count({ where })
    return count > 0
  }
}
