import express from 'express'
import request from 'supertest'
import { createUpload, FileType } from '../services/FileUploadService'
import { mediaService } from '../services/MediaService'

describe('Upload middleware memoryStorage guarantees', () => {
  const buildApp = (mw: express.RequestHandler) => {
    const app = express()
    app.post('/upload', mw, (req, res) => {
      const hasBuffer = Boolean(req.file && Buffer.isBuffer(req.file.buffer) && req.file.buffer.length > 0)
      res.status(hasBuffer ? 200 : 500).json({ hasBuffer, size: req.file?.size ?? 0 })
    })
    return app
  }

  it('populates req.file.buffer via FileUploadService.createUpload(AVATAR)', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const res = await request(buildApp(createUpload(FileType.AVATAR).single('file')))
      .post('/upload')
      .attach('file', pngBytes, { filename: 'avatar.png', contentType: 'image/png' })
    expect(res.status).toBe(200)
    expect(res.body.hasBuffer).toBe(true)
    expect(res.body.size).toBe(pngBytes.length)
  })

  it('populates req.file.buffer via shared mediaService', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const res = await request(buildApp(mediaService.single('file')))
      .post('/upload')
      .attach('file', pngBytes, { filename: 'photo.png', contentType: 'image/png' })
    expect(res.status).toBe(200)
    expect(res.body.hasBuffer).toBe(true)
  })

  it('rejects disallowed MIME types cleanly', async () => {
    const res = await request(buildApp(createUpload(FileType.AVATAR).single('file')))
      .post('/upload')
      .attach('file', Buffer.from('console.log(1)'), {
        filename: 'evil.html',
        contentType: 'text/html',
      })
    expect(res.status).toBe(500)
  })
})
