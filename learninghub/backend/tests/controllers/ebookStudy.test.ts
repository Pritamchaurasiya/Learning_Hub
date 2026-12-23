import express from 'express'
import request from 'supertest'
import { ebooksController } from '../../src/controllers/ebooksController'
import { AIServiceFactory } from '../../src/services/ai/AIServiceFactory'

jest.mock('../../src/services/ai/AIServiceFactory', () => ({
  AIServiceFactory: { getAgent: jest.fn() },
}))
const generateJSON = jest.fn()
const app = express()
app.use(express.json())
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
