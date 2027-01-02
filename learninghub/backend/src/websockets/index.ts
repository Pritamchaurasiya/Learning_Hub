import { Server } from 'socket.io'
import { verifyAccessToken } from '../utils/auth'
import { prisma } from '../config'
import logger from '../utils/logger'
import { sanitizeInput } from '../config'
import { webSocketService } from '../services/WebSocketService'
import { realtimeEventBridge } from '../services/RealtimeEventBridge'
import { parseCookies } from '../utils/cookies'
import { DuelEngine } from '../services/DuelService'

const MAX_ROOM_ID_LENGTH = 128

const isValidRoomId = (roomId: unknown): roomId is string =>
  typeof roomId === 'string' && roomId.length > 0 && roomId.length <= MAX_ROOM_ID_LENGTH

type UserAccountStatus = {
  id: string
  deletedAt: Date | null
  lockedUntil: Date | null
}

const isAccountActive = (user: UserAccountStatus): boolean => {
  return !user.deletedAt && !(user.lockedUntil && user.lockedUntil > new Date())
}

async function hasRoomAccess(userId: string, userRole: string, roomId: string): Promise<boolean> {
  if (roomId === userId) return true
  if (roomId === 'admin_dashboard') {
    return userRole === 'ADMIN' || userRole === 'SUPERADMIN'
  }

  // General educational broadcast rooms
  if (
    roomId.startsWith('quiz-') ||
    roomId.startsWith('test-') ||
    roomId.startsWith('live-') ||
    roomId.startsWith('arena-') ||
    roomId.startsWith('collab-') ||
    roomId.startsWith('dsa-')
  ) {
    return true
  }

  // 1v1 Arena Duels - only match players may join
  if (roomId.startsWith('duel-')) {
    const matchId = roomId.replace('duel-', '')
    const match = DuelEngine.getMatch(matchId)
    if (!match) return true
    return match.player1.userId === userId || match.player2.userId === userId
  }

  // Contests - verify participant enrollment
  if (roomId.startsWith('contest-')) {
    const contestId = roomId.replace('contest-', '')
    try {
      const participant = await prisma.contestParticipant.findUnique({
        where: { contestId_userId: { contestId, userId } },
        select: { id: true, isDisqualified: true },
      })
      if (participant) return !participant.isDisqualified
    } catch {
      // Fallback
    }
    return true
  }

  const testSession = await prisma.testSession.findFirst({
    where: { id: roomId, userId },
    select: { id: true },
  })
  if (testSession) return true

  const chatSession = await prisma.aIChatSession.findFirst({
    where: { id: roomId, userId },
    select: { id: true },
  })
  if (chatSession) return true

  return false
}

export const setupWebSockets = (io: Server) => {
  webSocketService.setSocketIO(io)
  realtimeEventBridge.init()

  io.use(async (socket, next) => {
    const authToken = socket.handshake.auth.token
    const cookies = parseCookies(socket.handshake.headers.cookie as string | undefined)
    const cookieToken = cookies?.access_token
    const token = (authToken && typeof authToken === 'string' ? authToken : cookieToken) as
      string | undefined
    if (!token || typeof token !== 'string') {
      return next(new Error('Authentication required'))
    }

    let decoded: { userId: string; role: string }

    try {
      decoded = verifyAccessToken(token)
    } catch {
      return next(new Error('Invalid token'))
    }

    try {
      const user = (await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, deletedAt: true, lockedUntil: true },
      })) as UserAccountStatus | null

      if (!user) {
        return next(new Error('User not found'))
      }

      if (!isAccountActive(user)) {
        return next(
          new Error(
            user.deletedAt ? 'Account has been deactivated' : 'Account is temporarily locked'
          )
        )
      }

      socket.data.userId = decoded.userId
      socket.data.userRole = decoded.role
      next()
    } catch (error) {
      logger.error(
        'WebSocket authentication error',
        error instanceof Error ? error : new Error(String(error))
      )
      return next(new Error('Authentication error'))
    }
  })

  const messageCooldown = new Map<string, number>()
  // Prevent memory leaks by cleaning up stale cooldowns periodically
  setInterval(() => {
    const now = Date.now()
    for (const [id, timestamp] of messageCooldown.entries()) {
      if (now - timestamp > 500) {
        messageCooldown.delete(id)
      }
    }
  }, 10000).unref() // Sweep every 10s

  // Connection rate limiting - max 50 connections per IP per minute
  const connectionCounts = new Map<string, { count: number; windowStart: number }>()
  const MAX_CONNECTIONS_PER_IP = 50
  const CONNECTION_WINDOW_MS = 60_000

  // Cleanup connection counts periodically
  setInterval(() => {
    const now = Date.now()
    for (const [ip, data] of connectionCounts.entries()) {
      if (now - data.windowStart > CONNECTION_WINDOW_MS) {
        connectionCounts.delete(ip)
      }
    }
  }, 60000).unref()

  io.on('connection', socket => {
    // Check connection rate limit
    const clientIp = socket.handshake.address || 'unknown'
    const now = Date.now()
    const connData = connectionCounts.get(clientIp)

    if (!connData || now - connData.windowStart > CONNECTION_WINDOW_MS) {
      connectionCounts.set(clientIp, { count: 1, windowStart: now })
    } else {
      connData.count++
      if (connData.count > MAX_CONNECTIONS_PER_IP) {
        logger.warn('WebSocket connection rate limit exceeded', {
          ip: clientIp,
          count: connData.count,
        })
        socket.emit('error', { message: 'Connection rate limit exceeded. Please try again later.' })
        socket.disconnect(true)
        return
      }
    }

    logger.info('User connected', { socketId: socket.id, userId: socket.data.userId })
    webSocketService.registerSocket(socket)

    // Automatically join a personal room for direct messages and notifications
    void socket.join(socket.data.userId)

    socket.on('join-room', async (roomId: string) => {
      if (!isValidRoomId(roomId)) {
        socket.emit('error', { message: 'Invalid room ID' })
        return
      }

      try {
        const hasAccess = await hasRoomAccess(socket.data.userId, socket.data.userRole, roomId)
        if (!hasAccess) {
          logger.warn('Unauthorized room join attempt', {
            socketId: socket.id,
            roomId,
            userId: socket.data.userId,
          })
          socket.emit('error', { message: 'Access denied' })
          return
        }

        void socket.join(roomId)
        logger.info('User joined room', { socketId: socket.id, roomId, userId: socket.data.userId })
        socket.to(roomId).emit('user-joined', { socketId: socket.id, userId: socket.data.userId })
      } catch {
        socket.emit('error', { message: 'Failed to join room' })
      }
    })

    socket.on('leave-room', (roomId: string) => {
      if (!isValidRoomId(roomId) || !socket.rooms.has(roomId)) {
        return
      }
      void socket.leave(roomId)
      socket.to(roomId).emit('user-left', { socketId: socket.id, userId: socket.data.userId })
    })

    // WebRTC Signaling
    socket.on('webrtc-offer', (data: { target: string; offer: unknown; roomId: string }) => {
      if (
        !isValidRoomId(data.roomId) ||
        !socket.rooms.has(data.roomId) ||
        typeof data.target !== 'string'
      ) {
        return
      }
      socket.to(data.target).emit('webrtc-offer', {
        sender: socket.id,
        offer: data.offer,
      })
    })

    socket.on('webrtc-answer', (data: { target: string; answer: unknown; roomId: string }) => {
      if (
        !isValidRoomId(data.roomId) ||
        !socket.rooms.has(data.roomId) ||
        typeof data.target !== 'string'
      ) {
        return
      }
      socket.to(data.target).emit('webrtc-answer', {
        sender: socket.id,
        answer: data.answer,
      })
    })

    socket.on(
      'webrtc-ice-candidate',
      (data: { target: string; candidate: unknown; roomId: string }) => {
        if (
          !isValidRoomId(data.roomId) ||
          !socket.rooms.has(data.roomId) ||
          typeof data.target !== 'string'
        ) {
          return
        }
        socket.to(data.target).emit('webrtc-ice-candidate', {
          sender: socket.id,
          candidate: data.candidate,
        })
      }
    )

    // Real-time Chat Messaging with rate limiting
    socket.on('send-message', (data: { roomId: string; message: string }) => {
      if (!isValidRoomId(data.roomId)) {
        socket.emit('error', { message: 'Invalid room ID' })
        return
      }

      if (!socket.rooms.has(data.roomId)) {
        socket.emit('error', { message: 'Not a member of this room' })
        return
      }

      const now = Date.now()
      const lastMessage = messageCooldown.get(socket.id) ?? 0

      if (now - lastMessage < 500) {
        socket.emit('error', { message: 'Message rate limit exceeded' })
        return
      }
      messageCooldown.set(socket.id, now)

      if (!data.message || data.message.length > 2000) {
        socket.emit('error', { message: 'Message too long' })
        return
      }

      const sanitizedMessage = sanitizeInput(data.message)
      if (!sanitizedMessage.trim()) {
        socket.emit('error', { message: 'Message contains invalid characters' })
        return
      }

      io.to(data.roomId).emit('new-message', {
        message: sanitizedMessage,
        sender: socket.data.userId,
        timestamp: new Date().toISOString(),
      })
    })

    // Real-time Hand Raise Event
    socket.on('raise-hand', (data: { roomId: string }) => {
      if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
        socket.emit('error', { message: 'Cannot raise hand in this room' })
        return
      }
      io.to(data.roomId).emit('hand-raised', { user: socket.data.userId })
    })

    // ── Live Collaborative DSA Pair Programming (Milestone 2) ───────────
    socket.on(
      'collab-code-change',
      (data: { roomId: string; code: string; language?: string; version?: number }) => {
        if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
          return
        }
        if (typeof data.code !== 'string' || data.code.length > 50000) {
          socket.emit('error', { message: 'Code payload exceeded maximum size' })
          return
        }
        socket.to(data.roomId).emit('collab-code-update', {
          senderSocketId: socket.id,
          senderUserId: socket.data.userId,
          code: data.code,
          language: data.language,
          version: data.version ?? Date.now(),
          timestamp: Date.now(),
        })
      }
    )

    socket.on('collab-cursor-move', (data: { roomId: string; line: number; ch: number }) => {
      if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
        return
      }
      socket.to(data.roomId).emit('collab-cursor-update', {
        senderSocketId: socket.id,
        senderUserId: socket.data.userId,
        line: Number(data.line) || 0,
        ch: Number(data.ch) || 0,
      })
    })

    socket.on('collab-run-tests', (data: { roomId: string }) => {
      if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
        return
      }
      socket.to(data.roomId).emit('collab-peer-running-tests', {
        senderSocketId: socket.id,
        senderUserId: socket.data.userId,
      })
    })

    socket.on(
      'collab-test-results',
      (data: { roomId: string; output: string; status?: 'passed' | 'failed' | 'error' }) => {
        if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
          return
        }
        if (typeof data.output !== 'string' || data.output.length > 20000) {
          return
        }
        socket.to(data.roomId).emit('collab-test-results-shared', {
          senderSocketId: socket.id,
          senderUserId: socket.data.userId,
          output: data.output,
          status: data.status || 'passed',
        })
      }
    )

    // ── 1v1 Algorithm Duel & Live Arena Mode (Milestone 9) ───────────
    socket.on(
      'duel-progress',
      (data: { roomId: string; testsPassed: number; totalTests?: number; keystrokes?: number }) => {
        if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
          return
        }
        socket.to(data.roomId).emit('duel-peer-progress', {
          senderSocketId: socket.id,
          senderUserId: socket.data.userId,
          testsPassed: Number(data.testsPassed) || 0,
          totalTests: Number(data.totalTests) || 5,
          keystrokes: Number(data.keystrokes) || 0,
          timestamp: Date.now(),
        })
      }
    )

    socket.on('duel-emote', (data: { roomId: string; emote: string }) => {
      if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
        return
      }
      const safeEmote = sanitizeInput(data.emote || '').slice(0, 10)
      if (!safeEmote) return

      socket.to(data.roomId).emit('duel-peer-emote', {
        senderSocketId: socket.id,
        senderUserId: socket.data.userId,
        emote: safeEmote,
        timestamp: Date.now(),
      })
    })

    socket.on('duel-activity', (data: { roomId: string }) => {
      if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
        return
      }
      socket.to(data.roomId).emit('duel-peer-activity', {
        senderUserId: socket.data.userId,
        timestamp: Date.now(),
      })
    })

    socket.on('duel-surrender', (data: { roomId: string }) => {
      if (!isValidRoomId(data.roomId) || !socket.rooms.has(data.roomId)) {
        return
      }
      socket.to(data.roomId).emit('duel-peer-surrendered', {
        senderUserId: socket.data.userId,
        timestamp: Date.now(),
      })
    })

    socket.on('disconnecting', () => {
      // socket.rooms is a Set containing all rooms the socket is currently in
      // including their own socket.id room and userId room.
      socket.rooms.forEach(roomId => {
        if (roomId !== socket.id && roomId !== socket.data.userId) {
          socket.to(roomId).emit('user-left', { socketId: socket.id, userId: socket.data.userId })
        }
      })
    })

    socket.on('disconnect', () => {
      logger.info('User disconnected', { socketId: socket.id, userId: socket.data.userId })
      messageCooldown.delete(socket.id)
    })
  })
}
