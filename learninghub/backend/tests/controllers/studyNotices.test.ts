import express, { type NextFunction, type Request, type Response } from 'express'
import request from 'supertest'
import { prisma } from '../../src/prismaClient'
import study from '../../src/routes/v1/study.routes'

jest.mock('../../src/middleware/authMiddleware', () => ({
  authenticate: (req: Request, _res: Response, next: NextFunction) => {
    Object.assign(req, { user: { userId: 'alice' } })
    next()
  },
}))
const app = express().use(study)
describe('Student notices', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] })
    jest.setSystemTime(new Date('2026-12-23T19:00:00Z'))
    ;(prisma.studyItem.findMany as jest.Mock).mockResolvedValue([])
  })
  afterEach(() => jest.useRealTimers())
  it('includes today in India and enforces search, source and ownership before the cursor', async () => {
    await request(app)
      .get('/updates')
      .query({
        when: 'upcoming',
        cursor: 'last',
        examId: 'bca',
        saved: true,
        source: 'official',
        q: 'BCA 50%',
      })
      .expect(200)
    expect(prisma.studyItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          kind: 'notice',
          examId: 'bca',
          archived: false,
          eventAt: { gte: new Date('2026-12-23T18:30:00Z') },
          saves: { some: { userId: 'alice' } },
          url: { startsWith: 'https://' },
          AND: [
            expect.anything(),
            expect.objectContaining({
              OR: expect.arrayContaining([{ title: { contains: '50\\%', mode: 'insensitive' } }]),
            }),
          ],
        }),
        cursor: { id: 'last' },
        orderBy: [{ eventAt: 'asc' }, { id: 'asc' }],
      })
    )
  })
  it('limits recent announcements to seven calendar days without future posts', async () => {
    await request(app).get('/updates?when=recent').expect(200)
    expect(prisma.studyItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          publishedAt: { gte: new Date('2026-12-17T18:30:00Z'), lte: new Date() },
        }),
      })
    )
  })
  it('rejects unsupported dates and long searches', async () => {
    await request(app).get('/updates?when=invalid').expect(400)
    await request(app)
      .get('/updates')
      .query({ q: 'a'.repeat(151) })
      .expect(400)
    await request(app)
      .get('/updates')
      .query({ q: 'bad\0search' })
      .expect(400)
  })
  it('rejects an empty cursor before querying', async () => {
    ;(prisma.studyItem.findMany as jest.Mock).mockClear()
    await request(app).get('/updates?cursor=').expect(400)
    expect(prisma.studyItem.findMany).not.toHaveBeenCalled()
  })
})
