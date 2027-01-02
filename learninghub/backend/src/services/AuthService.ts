import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import type { Prisma, PrismaClient, User, UserRole } from '@prisma/client'
import { firebaseProviderLabel, type FirebaseIdentity } from './FirebaseGoogle'
import { AppError } from '../middleware/errorHandler'
import { UserRepository } from '../repositories'
import { AuditService } from './AuditService'
import { cacheService } from './CacheService'
import { invalidateUserAccountStatus } from '../middleware/authMiddleware'
import {
  jwtConfig,
  bcryptConfig,
  validatePasswordStrength,
  getUserBlacklistTtlSeconds,
  parseDurationToSeconds,
} from '../config'

import logger from '../utils/logger'
import { emailService } from './EmailService'

const invalidateAuthStatusCache = async (userId: string): Promise<void> => {
  // Close both the Redis/in-memory cache AND any in-flight status promise window.
  try {
    await invalidateUserAccountStatus(userId)
  } catch {
    // Cache failures must never break auth flows (fail open for cache only).
  }
}

export interface RegisterInput {
  email: string
  password: string
  username?: string
  role?: UserRole
}

// Only controllers that have verified a provider or WebAuthn response can supply this.
export type RegistrationProof =
  | { provider: string; subject: string }
  | { userId: string; passkey: { id: string; publicKey: Buffer<ArrayBuffer>; counter: bigint } }

export interface LoginInput {
  email: string
  password: string
  deviceId?: string
  deviceName?: string
  deviceType?: string
  ipAddress?: string
  userAgent?: string
}

export interface TokenPayload {
  userId: string
  email: string
  role: UserRole
  iat?: number
  exp?: number
}

export interface AuthTokens {
  accessToken: string
  refreshToken: string
  expiresIn: number
}

export interface LoginResult {
  user: Omit<User, 'password' | 'mfaSecret'>
  tokens: AuthTokens
}

export const isReservedDemoIdentity = (email: string): boolean =>
  ['student@learninghub.com', 'admin@learninghub.com'].includes(email.trim().toLowerCase())

export class AuthService {
  private userRepository: UserRepository
  private auditService: AuditService

  constructor(
    private prisma: PrismaClient,
    auditService?: AuditService
  ) {
    this.userRepository = new UserRepository(prisma)
    this.auditService = auditService ?? new AuditService(prisma)
  }

  /**
   * Register a new user
   */
  async register(
    input: RegisterInput,
    ipAddress?: string,
    proof?: RegistrationProof
  ): Promise<LoginResult> {
    if (typeof input.email !== 'string') {
      throw new Error('Invalid email format')
    }
    const normalizedEmail = input.email.trim().toLowerCase()
    const normalizedUsername =
      typeof input.username === 'string' && input.username.trim().length > 0
        ? input.username.trim()
        : undefined
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(normalizedEmail)) {
      throw new Error('Invalid email format')
    }

    if (isReservedDemoIdentity(normalizedEmail)) {
      throw new Error('Registration failed: Invalid request')
    }

    // Validate password strength
    const passwordValidation = validatePasswordStrength(input.password)
    if (!passwordValidation.valid) {
      throw new Error(`Password validation failed: ${passwordValidation.errors.join(', ')}`)
    }

    // Check if email is taken (use generic message to prevent enumeration)
    const existingUser = await this.userRepository.findByEmail(normalizedEmail)
    if (existingUser) {
      throw new Error('Registration failed: Invalid request')
    }

    // Check if username is taken (use generic message to prevent enumeration)
    if (normalizedUsername) {
      const existingUsername = await this.userRepository.findByUsername(normalizedUsername)
      if (existingUsername) {
        throw new Error('Registration failed: Invalid request')
      }
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(input.password, bcryptConfig.rounds)

    // Persist the account and its first session in one write. A failed session insert
    // must not leave an account that blocks a retry. Only a provider verifies email.
    // Catch concurrent duplicate email P2002 so registration never leaks HTTP 500.
    const verifiedIdentity = proof && 'provider' in proof ? proof : undefined
    const identity = {
      id: proof && 'passkey' in proof ? proof.userId : crypto.randomUUID(),
      email: normalizedEmail,
      role: input.role ?? ('STUDENT' as UserRole),
    }
    const { tokens, refreshRecord } = this.issueTokens(identity)
    const account = {
      ...identity,
      password: hashedPassword,
      username: normalizedUsername,
      refreshTokens: { create: refreshRecord },
      ...(proof &&
        'passkey' in proof && {
          passkey: { create: proof.passkey },
        }),
      ...(verifiedIdentity && {
        emailVerified: true,
        emailVerifiedAt: new Date(),
        socialIdentities: { create: verifiedIdentity },
      }),
    } satisfies Prisma.UserCreateInput
    let user: User
    try {
      user = await this.userRepository.create(account)
    } catch (err) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new Error('Registration failed: Invalid request')
      }
      throw err
    }

    // Log audit event
    await this.auditService.log({
      action: 'CREATE',
      userId: user.id,
      entityType: 'User',
      entityId: user.id,
      description: 'User registered',
      ipAddress,
    })

    // The provider has already proved control of this address.
    if (!verifiedIdentity) {
      try {
        const rawToken = crypto.randomBytes(32).toString('hex')
        const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex')
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
        await this.prisma.verificationToken.upsert({
          where: { userId: user.id },
          update: { token: hashedToken, expiresAt },
          create: { userId: user.id, token: hashedToken, expiresAt },
        })
        // Without Redis the queue delivers inline. Slow SMTP must not leave a created
        // account waiting for a session. The verification token is already persisted.
        void emailService
          .sendVerificationEmail(user.email, rawToken, user.username ?? undefined)
          .catch(() => logger.warn('Verification email delivery failed during registration'))
      } catch (error) {
        logger.error(
          'Failed to send verification email during registration',
          error instanceof Error ? error : new Error(String(error))
        )
      }
    }

    return {
      user: this.sanitizeUser(user),
      tokens,
    }
  }

  /**
   * Login user
   */
  async login(
    input: LoginInput
  ): Promise<LoginResult | { user: LoginResult['user']; tokens: null }> {
    if (typeof input.email !== 'string') {
      throw new Error('Invalid email format')
    }
    const normalizedEmail = input.email.trim().toLowerCase()

    // Legacy demo accounts may already exist in the database.
    if (isReservedDemoIdentity(normalizedEmail) && process.env.NODE_ENV !== 'development') {
      throw new Error('Invalid credentials')
    }

    const user = await this.userRepository.findByEmail(normalizedEmail)

    if (!user) {
      throw new Error('Invalid credentials')
    }

    // Enforce account lockouts consistently for every identity, including demo identities.
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const remainingMinutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000)
      throw new Error(`Account locked. Try again in ${remainingMinutes} minutes`)
    }

    // Verify only against the password hash stored for this user. No demo-password bypasses.
    const isValidPassword = await bcrypt.compare(input.password, user.password)

    if (!isValidPassword) {
      // Increment failed login attempts
      await this.userRepository.incrementFailedLogins(user.id)
      // A lockout may have just been set — close the auth-status cache window.
      await invalidateAuthStatusCache(user.id)

      // Log failed attempt
      await this.auditService.log({
        action: 'LOGIN',
        userId: user.id,
        description: 'Failed login attempt',
        severity: 'WARNING',
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      })

      throw new Error('Invalid credentials')
    }

    // A password check alone must not create a session for an MFA account.
    if (user.mfaEnabled) return { user: this.sanitizeUser(user), tokens: null }
    return this.completeLogin(user, input)
  }

  // Linking is an explicit action by a signed-in student. Never merge accounts on an email match.
  async googleStudent(identity: FirebaseIdentity, linkUserId?: string): Promise<User> {
    const { email, uid, projectId } = identity
    const label = firebaseProviderLabel(identity.provider)
    const projectId_uid = { projectId, uid }
    const denied = new AppError('Use your original sign-in method for this account.', 403)
    const check = (user: User) => {
      if (
        user.deletedAt ||
        user.role !== 'STUDENT' ||
        user.email.toLowerCase() !== email ||
        (user.lockedUntil && user.lockedUntil > new Date())
      )
        throw denied
      return user
    }
    if (isReservedDemoIdentity(email)) throw denied
    const lookup = () =>
      this.prisma.firebaseIdentity.findUnique({
        where: { projectId_uid },
        include: { user: true },
      })
    const match = await lookup()
    if (match) {
      if (linkUserId && linkUserId !== match.userId) throw denied
      return check(match.user)
    }
    const conflict = new AppError(
      `Sign in with your password first, then connect ${label} in Settings under Account.`,
      409
    )
    try {
      if (linkUserId) {
        const linked = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
          const user = await tx.user.findUnique({ where: { id: linkUserId } })
          if (!user || user.email.toLowerCase() !== email)
            throw new AppError(
              `Choose the ${label} account with your LearningHub email address.`,
              403
            )
          check(user)
          await tx.firebaseIdentity.create({ data: { ...projectId_uid, userId: user.id } })
          return tx.user.update({
            where: { id: user.id, email: user.email },
            data: {
              emailVerified: true,
              emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
            },
          })
        })
        await cacheService.delete(cacheService.userKey(linked.id))
        await this.auditService.log({
          action: 'SETTINGS_CHANGE',
          userId: linked.id,
          description: `${label} account linked`,
          severity: 'INFO',
        })
        return linked
      }
      if (
        await this.prisma.user.findFirst({
          where: { email: { equals: email, mode: 'insensitive' } },
          select: { id: true },
        })
      ) {
        const created = await lookup()
        if (created) return check(created.user)
        throw conflict
      }
      // A random, discarded secret satisfies the legacy non-null password schema.
      const password = await bcrypt.hash(
        crypto.randomBytes(32).toString('hex'),
        bcryptConfig.rounds
      )
      const createdUser = await this.prisma.user.create({
        data: {
          email,
          password,
          role: 'STUDENT',
          emailVerified: true,
          emailVerifiedAt: new Date(),
          firebaseIdentity: { create: projectId_uid },
        },
      })
      await this.auditService.log({
        action: 'CREATE',
        userId: createdUser.id,
        description: `Student account created via ${label} Sign-In`,
        severity: 'INFO',
      })
      return createdUser
    } catch (err) {
      if ((err as { code?: string })?.code !== 'P2002') throw err
      const concurrent = await lookup()
      if (concurrent && (!linkUserId || linkUserId === concurrent.userId))
        return check(concurrent.user)
      if (linkUserId) {
        throw new AppError(
          'A social sign-in account is already connected to this LearningHub account.',
          409
        )
      }
      throw conflict
    }
  }

  async completeLogin(
    user: User,
    input: Omit<LoginInput, 'email' | 'password'>
  ): Promise<LoginResult> {
    // Update login statistics
    await this.userRepository.incrementLoginCount(user.id)

    // Create session
    await this.createSession(user.id, {
      deviceId: input.deviceId,
      deviceName: input.deviceName,
      deviceType: input.deviceType,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    })

    // Log successful login
    await this.auditService.log({
      action: 'LOGIN',
      userId: user.id,
      description: 'User logged in successfully',
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    })

    // Generate tokens
    const tokens = await this.generateTokens(user)

    // Cache user data
    await cacheService.set(cacheService.userKey(user.id), this.sanitizeUser(user), 300)

    return {
      user: this.sanitizeUser(user),
      tokens,
    }
  }

  /**
   * Refresh access token
   */
  async refreshToken(refreshToken: string): Promise<AuthTokens> {
    try {
      // Verify refresh token with pinned algorithm/issuer/audience
      const decoded = jwt.verify(refreshToken, jwtConfig.refreshSecret, {
        algorithms: [jwtConfig.algorithm as jwt.Algorithm],
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
      }) as TokenPayload

      // Check if token exists in database and is not revoked
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex')
      const storedToken = await this.prisma.refreshToken.findUnique({
        where: { token: tokenHash },
      })

      if (!storedToken || storedToken.revokedAt || storedToken.expiresAt < new Date()) {
        throw new Error('Invalid refresh token')
      }

      // Get user
      const user = await this.userRepository.findById(decoded.userId)
      if (!user || user.deletedAt || (user.lockedUntil && user.lockedUntil > new Date())) {
        throw new Error('User not found, deleted, or locked')
      }

      // Mark old token as used atomically — prevents race condition on concurrent refreshToken calls
      const newTokens = await this.prisma.$transaction(async tx => {
        const freshUser = await tx.user.findUnique({
          where: { id: user.id },
          select: { deletedAt: true, lockedUntil: true },
        })
        if (
          !freshUser ||
          freshUser.deletedAt ||
          (freshUser.lockedUntil && freshUser.lockedUntil > new Date())
        ) {
          throw new Error('User not found, deleted, or locked')
        }
        const updated = await tx.refreshToken.updateMany({
          where: { id: storedToken.id, usedAt: null },
          data: { usedAt: new Date() },
        })
        if (updated.count === 0) {
          throw new Error('Refresh token already used — possible token reuse attack')
        }

        // Generate new tokens within the same transaction
        // We need to replicate the token generation logic here to keep it in the transaction
        const payload: TokenPayload = {
          userId: user.id,
          email: user.email,
          role: user.role,
        }

        const accessTtlSeconds = parseDurationToSeconds(jwtConfig.accessExpiresIn, 900)
        const refreshTtlSeconds = parseDurationToSeconds(jwtConfig.refreshExpiresIn, 7 * 86_400)

        const accessToken = jwt.sign(payload, jwtConfig.accessSecret, {
          jwtid: crypto.randomUUID(),
          expiresIn: accessTtlSeconds,
          issuer: jwtConfig.issuer,
          audience: jwtConfig.audience,
          algorithm: jwtConfig.algorithm as jwt.Algorithm,
        })

        const refreshToken = jwt.sign(
          { ...payload, tokenId: crypto.randomUUID() },
          jwtConfig.refreshSecret,
          {
            expiresIn: refreshTtlSeconds,
            algorithm: jwtConfig.algorithm as jwt.Algorithm,
            issuer: jwtConfig.issuer,
            audience: jwtConfig.audience,
          }
        )

        // Store refresh token in DB for revocation tracking (derived from jwtConfig.refreshExpiresIn)
        const refreshExpiresAt = new Date(Date.now() + refreshTtlSeconds * 1000)

        const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex')
        await tx.refreshToken.create({
          data: {
            userId: user.id,
            token: refreshTokenHash,
            expiresAt: refreshExpiresAt,
          },
        })

        // Clean up old refresh tokens (keep only last 10 per user)
        const tokensToKeep = await tx.refreshToken.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: { id: true },
        })
        if (tokensToKeep.length > 0) {
          await tx.refreshToken.deleteMany({
            where: {
              userId: user.id,
              id: { notIn: tokensToKeep.map(t => t.id) },
              revokedAt: null,
            },
          })
        }

        return {
          accessToken,
          refreshToken,
          expiresIn: accessTtlSeconds,
        }
      })

      return newTokens
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error('Refresh token expired')
      }
      if (
        error instanceof jwt.JsonWebTokenError ||
        (error instanceof Error &&
          /^(Invalid refresh token|User not found|Refresh token already used)/.test(error.message))
      ) {
        throw new Error('Invalid refresh token')
      }
      // A database outage is retryable and must not invalidate a learner's session.
      throw error
    }
  }

  /**
   * Logout user
   */
  async logout(
    userId?: string,
    refreshToken?: string,
    ipAddress?: string,
    accessToken?: string
  ): Promise<void> {
    // Revoke refresh token if provided
    if (refreshToken) {
      const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex')
      await this.prisma.refreshToken.updateMany({
        where: { token: tokenHash, ...(userId && { userId }) },
        data: { revokedAt: new Date() },
      })
    }

    // Blacklist current access token
    if (accessToken) {
      const hashedAccess = crypto.createHash('sha256').update(accessToken).digest('hex')
      await cacheService.set(`bl:token:${hashedAccess}`, 'revoked', getUserBlacklistTtlSeconds(900))
    }

    // Update lastActive if userId provided
    if (userId) {
      await this.prisma.user
        .update({
          where: { id: userId },
          data: { lastActive: new Date() },
        })
        .catch(() => {}) // Ignore errors for lastActive update

      // Clear user cache
      await cacheService.delete(cacheService.userKey(userId))
    }

    // Log logout if userId provided
    if (userId) {
      await this.auditService.log({
        action: 'LOGOUT',
        userId,
        description: 'User logged out',
        ipAddress,
      })
    }
  }

  /**
   * Logout from all devices
   */
  async logoutAllDevices(userId: string, ipAddress?: string, accessToken?: string): Promise<void> {
    // Revoke all refresh tokens
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    })

    // Clear all user sessions
    await this.prisma.userSession.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    })

    const blacklistTtl = getUserBlacklistTtlSeconds(900)
    // Globally blacklist all previously issued access tokens for this user
    await cacheService.set(`bl:user:${userId}`, Date.now(), blacklistTtl)

    if (accessToken) {
      const hashedAccess = crypto.createHash('sha256').update(accessToken).digest('hex')
      await cacheService.set(`bl:token:${hashedAccess}`, 'revoked', blacklistTtl)
    }

    // Clear user cache
    await cacheService.deletePattern(`user:${userId}*`)
    // Immediately close the auth status cache window (see authMiddleware)
    await invalidateAuthStatusCache(userId)
    await cacheService.delete(cacheService.userKey(userId))
    await cacheService.set(`bl:user:${userId}`, Date.now(), blacklistTtl)

    // Log security event
    await this.auditService.log({
      action: 'LOGOUT',
      userId,
      description: 'User logged out from all devices',
      severity: 'INFO',
      ipAddress,
    })
  }

  /**
   * Change password
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    ipAddress?: string
  ): Promise<void> {
    // Get user
    const user = await this.userRepository.findById(userId)
    if (!user) {
      throw new Error('User not found')
    }

    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, user.password)
    if (!isValidPassword) {
      throw new Error('Current password is incorrect')
    }

    // Validate new password strength
    const passwordValidation = validatePasswordStrength(newPassword)
    if (!passwordValidation.valid) {
      throw new Error(`Password validation failed: ${passwordValidation.errors.join(', ')}`)
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, bcryptConfig.rounds)

    // Update password
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { password: hashedPassword } }),
      this.prisma.passwordResetToken.deleteMany({ where: { userId } }),
    ])

    // Revoke all existing tokens (force re-login)
    await this.logoutAllDevices(userId, ipAddress)

    // Log password change
    await this.auditService.log({
      action: 'PASSWORD_CHANGE',
      userId,
      description: 'Password changed',
      severity: 'INFO',
      ipAddress,
    })
  }

  /**
   * Verify access token
   */
  verifyAccessToken(token: string): TokenPayload {
    try {
      const decoded = jwt.verify(token, jwtConfig.accessSecret, {
        algorithms: [jwtConfig.algorithm as jwt.Algorithm],
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
      }) as TokenPayload & { type?: unknown }
      if (decoded.type === 'admin_mfa') {
        throw new Error('Invalid token')
      }
      return decoded
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        throw new Error('Token expired')
      }
      throw new Error('Invalid token')
    }
  }

  /**
   * Get user by ID (with caching)
   */
  async getUserById(userId: string): Promise<Omit<User, 'password' | 'mfaSecret'> | null> {
    // Try cache first
    const cached = await cacheService.get<Omit<User, 'password' | 'mfaSecret'>>(
      cacheService.userKey(userId)
    )
    if (cached) return cached

    // Get from database
    const user = await this.userRepository.findById(userId)
    if (!user) return null

    const sanitized = this.sanitizeUser(user)

    // Cache for 5 minutes
    await cacheService.set(cacheService.userKey(userId), sanitized, 300)

    return sanitized
  }

  /**
   * Generate JWT tokens
   */
  private issueTokens(user: Pick<User, 'id' | 'email' | 'role'>) {
    const payload: TokenPayload = {
      userId: user.id,
      email: user.email,
      role: user.role,
    }

    const accessTtlSeconds = parseDurationToSeconds(jwtConfig.accessExpiresIn, 900)
    const refreshTtlSeconds = parseDurationToSeconds(jwtConfig.refreshExpiresIn, 7 * 86_400)

    const accessToken = jwt.sign(payload, jwtConfig.accessSecret, {
      jwtid: crypto.randomUUID(),
      expiresIn: accessTtlSeconds,
      issuer: jwtConfig.issuer,
      audience: jwtConfig.audience,
      algorithm: jwtConfig.algorithm as jwt.Algorithm,
    })

    const refreshToken = jwt.sign(
      { ...payload, tokenId: crypto.randomUUID() },
      jwtConfig.refreshSecret,
      {
        expiresIn: refreshTtlSeconds,
        algorithm: jwtConfig.algorithm as jwt.Algorithm,
        issuer: jwtConfig.issuer,
        audience: jwtConfig.audience,
      }
    )

    // Store refresh token in DB for revocation tracking (derived from jwtConfig.refreshExpiresIn)
    const refreshExpiresAt = new Date(Date.now() + refreshTtlSeconds * 1000)

    const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex')
    return {
      tokens: { accessToken, refreshToken, expiresIn: accessTtlSeconds },
      refreshRecord: { token: refreshTokenHash, expiresAt: refreshExpiresAt },
    }
  }

  private async generateTokens(user: User): Promise<AuthTokens> {
    const { tokens, refreshRecord } = this.issueTokens(user)
    await this.prisma.refreshToken.create({ data: { userId: user.id, ...refreshRecord } })

    // Clean up old refresh tokens (keep only last 10 per user)
    const tokensToKeep = await this.prisma.refreshToken.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true },
    })
    if (tokensToKeep.length > 0) {
      await this.prisma.refreshToken.deleteMany({
        where: {
          userId: user.id,
          id: { notIn: tokensToKeep.map(t => t.id) },
          revokedAt: null,
        },
      })
    }

    return tokens
  }

  /**
   * Create user session
   */
  private async createSession(
    userId: string,
    sessionData: {
      deviceId?: string
      deviceName?: string
      deviceType?: string
      ipAddress?: string
      userAgent?: string
    }
  ): Promise<void> {
    const expiresAt = new Date()
    expiresAt.setDate(expiresAt.getDate() + 30) // 30 days
    const maxSessions = parseInt(process.env.MAX_SESSIONS_PER_USER ?? '5', 10)

    // Use transaction to prevent race conditions when creating session and limiting count
    await this.prisma.$transaction(async tx => {
      // Create the new session
      await tx.userSession.create({
        data: {
          userId,
          sessionToken: crypto.randomBytes(32).toString('hex'),
          deviceId: sessionData.deviceId,
          deviceName: sessionData.deviceName,
          deviceType: sessionData.deviceType,
          ipAddress: sessionData.ipAddress,
          userAgent: sessionData.userAgent,
          expiresAt,
        },
      })

      // Count sessions and revoke excess atomically
      // We use a subquery to avoid race condition
      const sessions = await tx.userSession.findMany({
        where: { userId, isRevoked: false },
        orderBy: { lastUsedAt: 'desc' },
        select: { id: true },
      })

      if (sessions.length > maxSessions) {
        const idsToRevoke = sessions.slice(maxSessions).map(s => s.id)
        await tx.userSession.updateMany({
          where: { id: { in: idsToRevoke } },
          data: { isRevoked: true, revokedAt: new Date() },
        })
      }
    })
  }

  /**
   * Remove sensitive fields from user object
   */
  private sanitizeUser(user: User): Omit<User, 'password' | 'mfaSecret'> {
    const { password: _, mfaSecret: __, ...sanitized } = user
    return sanitized as Omit<User, 'password' | 'mfaSecret'>
  }

  /**
   * Update user profile
   */
  async updateProfile(
    userId: string,
    data: {
      username?: string
      email?: string
      bio?: string
      location?: string
      website?: string
    },
    ipAddress?: string
  ): Promise<Omit<User, 'password' | 'mfaSecret'>> {
    const normalizedEmail = data.email ? data.email.trim().toLowerCase() : undefined
    if (normalizedEmail !== undefined) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(normalizedEmail)) {
        throw new Error('Invalid email format')
      }
    }

    let emailChanged = false
    const updatedUser = await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      if (normalizedEmail !== undefined) {
        const current = await tx.user.findUnique({
          where: { id: userId },
          select: { email: true, firebaseIdentity: { select: { uid: true } } },
        })
        if (current && normalizedEmail !== current.email.toLowerCase()) {
          if (current.firebaseIdentity) {
            throw new AppError(
              'Keep your current email while Google Sign-In is connected to this account.',
              409
            )
          }
          const existingUser = await tx.user.findFirst({
            where: {
              email: { equals: normalizedEmail, mode: 'insensitive' },
              id: { not: userId },
            },
            select: { id: true },
          })
          if (existingUser) {
            throw new Error('Email is already in use')
          }
          emailChanged = true
        }
      }

      const trimmedUsername =
        typeof data.username === 'string' && data.username.trim().length > 0
          ? data.username.trim()
          : undefined
      const updateData = {
        ...(trimmedUsername && { username: trimmedUsername }),
        ...(emailChanged &&
          normalizedEmail && {
            email: normalizedEmail,
            emailVerified: false,
            emailVerifiedAt: null,
          }),
        ...(data.bio !== undefined && { bio: data.bio }),
        ...(data.location !== undefined && { location: data.location }),
        ...(data.website !== undefined && { website: data.website }),
      }

      if (emailChanged) {
        // Atomic guard against a concurrent Google account link flipping firebaseIdentity before update.
        const res = await tx.user.updateMany({
          where: { id: userId, firebaseIdentity: { is: null } },
          data: updateData,
        })
        if (res.count === 0) {
          throw new AppError(
            'Keep your current email while a social sign-in provider is connected to this account.',
            409
          )
        }
        return tx.user.findUniqueOrThrow({ where: { id: userId } })
      }

      return tx.user.update({ where: { id: userId }, data: updateData })
    })

    // Log profile update
    await this.auditService.log({
      action: emailChanged ? 'EMAIL_CHANGE' : 'SETTINGS_CHANGE',
      userId,
      description: emailChanged ? 'Email address changed' : 'Profile updated',
      severity: emailChanged ? 'WARNING' : 'INFO',
      ipAddress,
    })

    return this.sanitizeUser(updatedUser)
  }

  /**
   * Delete user account
   */
  async deleteAccount(userId: string, ipAddress?: string): Promise<void> {
    const now = new Date()
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
      this.prisma.userSession.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: now, revokedReason: 'account_deleted' },
      }),
      this.prisma.passwordResetToken.deleteMany({ where: { userId } }),
      this.prisma.verificationToken.deleteMany({ where: { userId } }),
      this.prisma.firebaseIdentity.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          deletedAt: now,
          email: `deleted_${userId}@deleted.local`,
          username: null,
          password: '',
          mfaEnabled: false,
          mfaSecret: null,
          dateOfBirth: null,
          bio: null,
          avatar: null,
          location: null,
          website: null,
          failedLogins: 0,
          lockedUntil: null,
        },
      }),
    ])

    const cacheResults = await Promise.allSettled([
      invalidateAuthStatusCache(userId),
      cacheService.delete(cacheService.userKey(userId)),
      cacheService.set(`bl:user:${userId}`, Date.now(), getUserBlacklistTtlSeconds(86_400)),
    ])
    for (const res of cacheResults) {
      if (res.status === 'rejected') {
        logger.error(
          `[AuthService.deleteAccount] Cache revocation failed for user ${userId}`,
          res.reason instanceof Error ? res.reason : new Error(String(res.reason))
        )
      }
    }

    // Log deletion
    await this.auditService.log({
      action: 'DELETE',
      userId,
      description: 'Account deleted',
      ipAddress,
    })
  }

  /**
   * Issue an offline recovery key after checking the account password.
   */
  async createRecoveryKey(userId: string, currentPassword: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { password: true },
    })
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) return null
    const key = crypto.randomBytes(16).toString('hex')
    const token = crypto.createHash('sha256').update(key).digest('hex')
    // One key slot per student. Rotating the key invalidates its predecessor.
    const id = `recovery:${userId}`
    const expiresAt = new Date(Date.now() + 365 * 86400000)
    await this.prisma.passwordResetToken.upsert({
      where: { id },
      create: { id, userId, token, expiresAt },
      update: { token, expiresAt, createdAt: new Date(), usedAt: null },
    })
    return key
  }

  async forgotPassword(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase()
    if (!normalizedEmail) return

    const user = await this.prisma.user.findUnique({ where: { email: normalizedEmail } })
    if (!user) {
      // Don't leak user existence
      return
    }

    // A public email request must never revoke the saved recovery key.
    await this.prisma.passwordResetToken.deleteMany({
      where: { userId: user.id, NOT: { id: `recovery:${user.id}` } },
    })

    const rawToken = crypto.randomBytes(32).toString('hex')
    const token = crypto.createHash('sha256').update(rawToken).digest('hex')
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000)

    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    })

    // Using emailService from outside (imported at the top)
    await emailService.sendPasswordResetEmail(user.email, rawToken, user.username ?? undefined)

    // Log event
    await this.auditService.log({
      action: 'SETTINGS_CHANGE',
      userId: user.id,
      description: 'Password reset requested',
      severity: 'INFO',
    })
  }

  /**
   * Send verification email
   */
  async sendVerificationEmail(userId: string): Promise<void> {
    const user = await this.userRepository.findById(userId)
    if (!user) {
      throw new Error('User not found')
    }

    if (user.emailVerified) {
      throw new Error('Email already verified')
    }

    const rawToken = crypto.randomBytes(32).toString('hex')
    const token = crypto.createHash('sha256').update(rawToken).digest('hex')
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)

    await this.prisma.verificationToken.upsert({
      where: { userId },
      update: { token, expiresAt },
      create: {
        userId,
        token,
        expiresAt,
      },
    })

    await emailService.sendVerificationEmail(user.email, rawToken, user.username ?? undefined)
  }

  /**
   * Verify email
   */
  async verifyEmail(rawToken: string): Promise<void> {
    const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex')

    const verificationToken = await this.prisma.verificationToken.findUnique({
      where: { token: hashedToken },
    })

    if (!verificationToken || verificationToken.expiresAt < new Date()) {
      throw new Error('Invalid or expired verification token')
    }

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: verificationToken.userId },
        data: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
      }),
      this.prisma.verificationToken.delete({
        where: { token: hashedToken },
      }),
    ])

    // Log event
    await this.auditService.log({
      action: 'LOGIN', // close enough, or user updated
      userId: verificationToken.userId,
      description: 'Email verified',
      severity: 'INFO',
    })
  }

  /**
   * Reset password with token
   */
  async resetPassword(token: string, newPassword: string, ipAddress?: string): Promise<void> {
    // Validate password strength
    const passwordValidation = validatePasswordStrength(newPassword)
    if (!passwordValidation.valid) {
      throw new Error(`Password validation failed: ${passwordValidation.errors.join(', ')}`)
    }

    const hashedToken = crypto.createHash('sha256').update(token).digest('hex')
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { token: hashedToken },
    })

    if (!resetToken || resetToken.expiresAt < new Date() || resetToken.usedAt) {
      throw new Error('Invalid or expired reset token')
    }

    const hashedPassword = await bcrypt.hash(newPassword, bcryptConfig.rounds)

    await this.prisma.$transaction(async tx => {
      // Serialize password changes on this user and consume the presented
      // token inside the same transaction. Losing requests roll back.
      await tx.user.update({
        where: { id: resetToken.userId },
        data: { password: hashedPassword, failedLogins: 0, lockedUntil: null },
      })
      const consumed = await tx.passwordResetToken.deleteMany({
        where: {
          id: resetToken.id,
          token: hashedToken,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
      })
      if (consumed.count !== 1) throw new Error('Invalid or expired reset token')
      const userId = resetToken.userId
      await tx.studentPasskey.deleteMany({ where: { userId } })
      await tx.studentSocialIdentity.deleteMany({ where: { userId } })
      await tx.passwordResetToken.deleteMany({ where: { userId } })
      await tx.refreshToken.deleteMany({ where: { userId } })
      await tx.userSession.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      })
    })
    await cacheService.set(
      `bl:user:${resetToken.userId}`,
      Date.now(),
      getUserBlacklistTtlSeconds(900)
    )
    await invalidateAuthStatusCache(resetToken.userId)

    // Log password reset
    await this.auditService.log({
      action: 'PASSWORD_CHANGE',
      userId: resetToken.userId,
      description: 'Password reset',
      ipAddress,
    })
  }
}

export default AuthService
