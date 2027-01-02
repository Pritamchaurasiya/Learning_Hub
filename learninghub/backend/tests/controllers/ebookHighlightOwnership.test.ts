import express from 'express'
import request from 'supertest'
import { prisma } from '../../src/prismaClient'
import { ebooksController } from '../../src/controllers/ebooksController'

jest.mock('../../src/prismaClient', () => ({
  prisma: {
    ebookHighlight: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      findFirst: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}))

const app = express()
app.use(express.json())
let authenticated = true
app.use((req, _res, next) => {
  if (authenticated) {
    Object.defineProperty(req, 'user', {
      configurable: true,
      value: { userId: 'reader-1' },
    })
  }
  next()
})
app.get('/ebooks/:id/highlights', ebooksController.getHighlights)
app.patch('/ebooks/:id/highlights/:highlightId', ebooksController.updateHighlight)
app.delete('/ebooks/:id/highlights/:highlightId', ebooksController.deleteHighlight)

describe('Ebook annotation ownership', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    authenticated = true
  })

  it('serves annotations with private no-store caching and user scoping', async () => {
    const highlights = [{ id: 'highlight-1', userId: 'reader-1', ebookId: 'book-1' }]
    ;(prisma.ebookHighlight.findMany as jest.Mock).mockResolvedValueOnce(highlights)

    const response = await request(app).get('/ebooks/book-1/highlights').expect(200)

    expect(response.headers['cache-control']).toBe('private, no-store')
    expect(prisma.ebookHighlight.findMany).toHaveBeenCalledWith({
      where: { userId: 'reader-1', ebookId: 'book-1' },
      orderBy: { createdAt: 'desc' },
    })
    expect(response.body.data).toEqual(highlights)
  })

  it('requires authentication to read annotations', async () => {
    authenticated = false

    await request(app).get('/ebooks/book-1/highlights').expect(401)

    expect(prisma.ebookHighlight.findMany).not.toHaveBeenCalled()
  })

  it('updates a note only within the authenticated user and ebook scope', async () => {
    const updated = {
      id: 'highlight-1',
      userId: 'reader-1',
      ebookId: 'book-1',
      chapterId: 'chapter-1',
      text: 'Selected text',
      note: 'Review again',
    }
    ;(prisma.ebookHighlight.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 })
    ;(prisma.ebookHighlight.findFirst as jest.Mock).mockResolvedValueOnce(updated)

    const response = await request(app)
      .patch('/ebooks/book-1/highlights/highlight-1')
      .send({ note: '  Review again  ' })
      .expect(200)

    expect(prisma.ebookHighlight.updateMany).toHaveBeenCalledWith({
      where: { id: 'highlight-1', userId: 'reader-1', ebookId: 'book-1' },
      data: { note: 'Review again' },
    })
    expect(prisma.ebookHighlight.findFirst).toHaveBeenCalledWith({
      where: { id: 'highlight-1', userId: 'reader-1', ebookId: 'book-1' },
    })
    expect(response.body.data.note).toBe('Review again')
  })

  it('rejects an oversized note without touching the database', async () => {
    await request(app)
      .patch('/ebooks/book-1/highlights/highlight-1')
      .send({ note: 'n'.repeat(2001) })
      .expect(400)

    expect(prisma.ebookHighlight.updateMany).not.toHaveBeenCalled()
  })

  it('does not reveal whether another user owns a requested highlight', async () => {
    ;(prisma.ebookHighlight.updateMany as jest.Mock).mockResolvedValueOnce({ count: 0 })

    const response = await request(app)
      .patch('/ebooks/book-1/highlights/highlight-from-another-reader')
      .send({ note: 'Change this' })
      .expect(404)

    expect(response.body.message).toBe('Highlight not found')
    expect(prisma.ebookHighlight.findFirst).not.toHaveBeenCalled()
  })

  it('requires authentication before updating or deleting annotations', async () => {
    authenticated = false

    await request(app)
      .patch('/ebooks/book-1/highlights/highlight-1')
      .send({ note: 'No access' })
      .expect(401)
    await request(app).delete('/ebooks/book-1/highlights/highlight-1').expect(401)

    expect(prisma.ebookHighlight.updateMany).not.toHaveBeenCalled()
    expect(prisma.ebookHighlight.deleteMany).not.toHaveBeenCalled()
  })

  it('returns not found when an already-removed highlight is deleted', async () => {
    ;(prisma.ebookHighlight.deleteMany as jest.Mock).mockResolvedValueOnce({ count: 0 })

    const response = await request(app)
      .delete('/ebooks/book-1/highlights/highlight-1')
      .expect(404)

    expect(response.body.message).toBe('Highlight not found')
  })
})
