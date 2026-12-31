import express from 'express'
import fs from 'fs'
import os from 'os'
import path from 'path'
import request from 'supertest'
import { streamMediaAsset } from '../controllers/videoStreamController'

describe('streamMediaAsset HTTP Range streaming', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-video-test-'))
  const videosDir = path.join(tempRoot, 'uploads', 'videos')
  const originalCwd = process.cwd()
  const sampleContent = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

  beforeAll(() => {
    fs.mkdirSync(videosDir, { recursive: true })
    fs.writeFileSync(path.join(videosDir, 'sample-clip.mp4'), sampleContent)
    process.chdir(tempRoot)
  })

  afterAll(() => {
    process.chdir(originalCwd)
    fs.rmSync(tempRoot, { recursive: true, force: true })
  })

  const buildApp = () => {
    const app = express()
    app.get('/stream/:assetId', streamMediaAsset)
    return app
  }

  it('rejects path traversal and disallowed extensions', async () => {
    const app = buildApp()
    const traversal = await request(app).get('/stream/..%2F..%2Fetc%2Fpasswd')
    expect(traversal.status).toBe(400)

    const badExt = await request(app).get('/stream/malware.exe')
    expect(badExt.status).toBe(400)
  })

  it('returns 200 full content without Range header', async () => {
    const res = await request(buildApp()).get('/stream/sample-clip.mp4')
    expect(res.status).toBe(200)
    expect(res.headers['accept-ranges']).toBe('bytes')
    expect(res.headers['content-type']).toContain('video/mp4')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
  })

  it('returns 206 Partial Content for valid Range header and 416 for invalid Range', async () => {
    const app = buildApp()
    const partial = await request(app)
      .get('/stream/sample-clip.mp4')
      .set('Range', 'bytes=0-9')
    expect(partial.status).toBe(206)
    expect(partial.headers['content-range']).toBe(`bytes 0-9/${sampleContent.length}`)
    expect(partial.headers['content-length']).toBe('10')

    const oob = await request(app)
      .get('/stream/sample-clip.mp4')
      .set('Range', 'bytes=999-1200')
    expect(oob.status).toBe(416)
  })
})
