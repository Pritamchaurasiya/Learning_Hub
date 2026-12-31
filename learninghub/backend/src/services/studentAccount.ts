import type { Request } from 'express'
import type { User } from '@prisma/client'
import bcrypt from 'bcryptjs'
import { prisma } from '../prismaClient'
import { AppError } from '../utils/errorHandler'

const denied = () => new AppError('This sign-in method is unavailable for this account.', 403)

export function student(user: User | null): User {
  if (
    !user ||
    user.role !== 'STUDENT' ||
    user.deletedAt ||
    (user.lockedUntil && user.lockedUntil > new Date()) ||
    ['student@learninghub.com', 'admin@learninghub.com'].includes(user.email.toLowerCase())
  )
    throw denied()
  return user
}

export function accountId(req: Request) {
  if (!req.user?.userId) throw denied()
  return req.user.userId
}

export async function currentStudent(req: Request, confirmPassword = false) {
  const user = student(await prisma.user.findUnique({ where: { id: accountId(req) } }))
  const password = req.body?.currentPassword
  if (
    confirmPassword &&
    (typeof password !== 'string' ||
      !password ||
      password.length > 128 ||
      !(await bcrypt.compare(password, user.password)))
  )
    throw new AppError('Check your current password.', 403)
  return user
}
