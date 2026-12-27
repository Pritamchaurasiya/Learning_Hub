import express from 'express'
import request from 'supertest'
import { ebooksController } from '../../src/controllers/ebooksController'
import { AIServiceFactory } from '../../src/services/ai/AIServiceFactory'
import { prisma } from '../../src/prismaClient'

jest.mock('../../src/services/ai/AIServiceFactory', () => ({
  AIServiceFactory: { getAgent: jest.fn() },
}))
const generateJSON = jest.fn()
const app = express()
app.use(express.json())
app.get('/ebooks', ebooksController.getEbooks)
app.get('/ebooks/:id', ebooksController.getEbookById)
app.get('/ebooks/:id/chapters', ebooksController.getChapters)
app.post('/summary', ebooksController.summarizeChapterAI)
app.post('/explain', ebooksController.explainParagraphAI)
app.post('/reading/:id', ebooksController.saveProgress)

describe('Chapter study', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(AIServiceFactory.getAgent as jest.Mock).mockReturnValue({ generateJSON })
  })
  it('passes chapter content to the provider and accepts a validated answer', async () => {
    generateJSON.mockResolvedValueOnce({
      summary: 'A cluster selects a leader.',
      keyTakeaways: ['Only one leader per term.'],
    })
    const result = await request(app)
      .post('/summary')
      .send({ chapterContent: 'Raft leader election' })
      .expect(200)
    expect(generateJSON).toHaveBeenCalledWith(
      expect.stringContaining('Raft leader election'),
      expect.anything()
    )
    expect(result.body.data).toMatchObject({ source: 'ai', summary: 'A cluster selects a leader.' })
  })
  it('does not label unrelated provider fixtures as chapter summaries', async () => {
    generateJSON.mockResolvedValueOnce({ questions: [{ text: 'Example' }] })
    await request(app).post('/summary').send({ chapterContent: 'Consensus' }).expect(503)
  })
  it('does not expose provider errors or send empty selections', async () => {
    await request(app).post('/explain').send({ paragraphText: ' ' }).expect(400)
    expect(generateJSON).not.toHaveBeenCalled()
    generateJSON.mockRejectedValueOnce(new Error('private provider message'))
    const response = await request(app)
      .post('/explain')
      .send({ paragraphText: 'A candidate requests votes.' })
      .expect(503)
    expect(response.text).not.toContain('private provider message')
  })
})


describe('Production ebook catalog integrity', () => {
  const originalNodeEnv = process.env.NODE_ENV

  beforeEach(() => {
    jest.clearAllMocks()
    process.env.NODE_ENV = 'production'
  })

  afterAll(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = originalNodeEnv
  })

  it('returns an honest empty catalog when no published ebooks exist', async () => {
    ;(prisma.ebook.findMany as jest.Mock).mockResolvedValue([])
    const response = await request(app).get('/ebooks').expect(200)
    expect(response.body).toEqual({ status: 'success', data: [] })
  })

  it('does not mask a production database failure with sample books', async () => {
    ;(prisma.ebook.findMany as jest.Mock).mockRejectedValue(new Error('database unavailable'))
    const response = await request(app).get('/ebooks').expect(500)
    expect(response.text).not.toContain('ebook-dsa-handbook')
  })

  it('returns 404 for a missing production ebook instead of a demo book', async () => {
    ;(prisma.ebook.findFirst as jest.Mock).mockResolvedValue(null)
    const response = await request(app).get('/ebooks/ebook-dsa-handbook').expect(404)
    expect(response.text).not.toContain('Algorithmic Mind')
  })

  it('returns an honest empty chapter list for a real ebook without chapters', async () => {
    ;(prisma.ebookChapter.findMany as jest.Mock).mockResolvedValue([])
    const response = await request(app).get('/ebooks/real-book/chapters').expect(200)
    expect(response.body).toEqual({ status: 'success', data: [] })
  })

  it('does not return fabricated chapter content after a production query failure', async () => {
    ;(prisma.ebookChapter.findMany as jest.Mock).mockRejectedValue(
      new Error('database unavailable')
    )
    const response = await request(app).get('/ebooks/ebook-dsa-handbook/chapters').expect(500)
    expect(response.text).not.toContain('Asymptotic Analysis')
  })
})
