import express, { RequestHandler } from 'express'
import fs from 'fs'
import os from 'os'
import path from 'path'
import request from 'supertest'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { prisma } from '../prismaClient'
import { optionalAuth } from '../middleware/authMiddleware'
import { streamMediaAsset } from '../controllers/videoStreamController'
import mediaRouter from '../routes/v1/media.routes'

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({})),
  GetObjectCommand: jest.fn().mockImplementation(args => args),
}))

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn().mockResolvedValue('https://r2.example.com/signed-video.mp4?sig=abc'),
}))

const getSignedUrlMock = getSignedUrl as jest.Mock
const testFindFirstMock = prisma.test.findFirst as jest.Mock
const enrollmentFindFirstMock = prisma.enrollment.findFirst as jest.Mock

describe('streamMediaAsset security, authorization, redirects, and HTTP Range streaming', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-video-test-'))
  const videosDir = path.join(tempRoot, 'uploads', 'videos')
  const outsideDir = path.join(tempRoot, 'outside')
  const originalCwd = process.cwd()
  const originalEnv = process.env
  const sampleContent = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'

  const writeManifest = (manifest: Record<string, unknown>) => {
    fs.writeFileSync(path.join(videosDir, 'manifest.json'), JSON.stringify(manifest))
  }

  const defaultManifest = () => ({
    'sample-clip.mp4': { visibility: 'public' },
    'sample-clip.webm': { visibility: 'public' },
    'sample-captions.vtt': { visibility: 'public' },
    'empty-clip.mp4': { visibility: 'public' },
    'paid-lesson.mp4': { visibility: 'enrolled', courseId: 'course-paid-1' },
    'escape-clip.mp4': { visibility: 'public' },
    'cloud-paid.mp4': {
      visibility: 'enrolled',
      courseId: 'course-paid-1',
      storageKey: 'courses/paid-1/lesson.mp4',
    },
    'cloud-public.mp4': {
      visibility: 'public',
      storageKey: 'public/showcase.mp4',
    },
  })

  const buildApp = (user?: { userId: string; email: string; role: string }) => {
    const app = express()
    app.use((req, _res, next) => {
      if (user) {
        req.user = user
      }
      next()
    })
    app.get('/stream/:assetId', streamMediaAsset)
    return app
  }

  beforeAll(() => {
    fs.mkdirSync(videosDir, { recursive: true })
    fs.mkdirSync(outsideDir, { recursive: true })
    fs.writeFileSync(path.join(videosDir, 'sample-clip.mp4'), sampleContent)
    fs.writeFileSync(path.join(videosDir, 'sample-clip.webm'), sampleContent)
    fs.writeFileSync(path.join(videosDir, 'sample-captions.vtt'), 'WEBVTT\n\n00:00.000 --> 00:01.000\nHi\n')
    fs.writeFileSync(path.join(videosDir, 'empty-clip.mp4'), '')
    fs.writeFileSync(path.join(videosDir, 'paid-lesson.mp4'), sampleContent)
    fs.writeFileSync(path.join(videosDir, 'unregistered.mp4'), sampleContent)
    const outsideSecret = path.join(outsideDir, 'secret.mp4')
    fs.writeFileSync(outsideSecret, 'TOP-SECRET')
    fs.symlinkSync(outsideSecret, path.join(videosDir, 'escape-clip.mp4'))
    fs.writeFileSync(
      path.join(outsideDir, 'external-manifest.json'),
      JSON.stringify({ 'sample-clip.mp4': { visibility: 'public' } })
    )
    writeManifest(defaultManifest())
    process.chdir(tempRoot)
  })

  beforeEach(() => {
    process.env = { ...originalEnv }
    delete process.env.AWS_ACCESS_KEY_ID
    delete process.env.AWS_SECRET_ACCESS_KEY
    delete process.env.S3_BUCKET
    delete process.env.VIDEO_S3_BUCKET
    delete process.env.S3_ENDPOINT
    delete process.env.VIDEO_S3_ENDPOINT
    delete process.env.S3_PUBLIC_ENDPOINT
    delete process.env.VIDEO_S3_PUBLIC_ENDPOINT
    getSignedUrlMock.mockClear()
    getSignedUrlMock.mockResolvedValue('https://r2.example.com/signed-video.mp4?sig=abc')
    writeManifest(defaultManifest())
  })

  afterAll(() => {
    process.env = originalEnv
    process.chdir(originalCwd)
    fs.rmSync(tempRoot, { recursive: true, force: true })
  })

  it('rejects path traversal and disallowed extensions', async () => {
    const app = buildApp()
    const traversal = await request(app).get('/stream/..%2F..%2Fetc%2Fpasswd')
    expect(traversal.status).toBe(400)

    const badExt = await request(app).get('/stream/malware.exe')
    expect(badExt.status).toBe(400)
  })

  it('fails closed (404) for unregistered assets, missing manifest, corrupt JSON, invalid schema, and symlinked manifest', async () => {
    const app = buildApp()

    const unregistered = await request(app).get('/stream/unregistered.mp4')
    expect(unregistered.status).toBe(404)

    fs.unlinkSync(path.join(videosDir, 'manifest.json'))
    expect((await request(app).get('/stream/sample-clip.mp4')).status).toBe(404)

    fs.writeFileSync(path.join(videosDir, 'manifest.json'), '{not-valid-json')
    expect((await request(app).get('/stream/sample-clip.mp4')).status).toBe(404)

    fs.writeFileSync(
      path.join(videosDir, 'manifest.json'),
      JSON.stringify({ 'sample-clip.mp4': { visibility: 'enrolled' } })
    )
    expect((await request(app).get('/stream/sample-clip.mp4')).status).toBe(404)

    fs.unlinkSync(path.join(videosDir, 'manifest.json'))
    fs.symlinkSync(
      path.join(outsideDir, 'external-manifest.json'),
      path.join(videosDir, 'manifest.json')
    )
    expect((await request(app).get('/stream/sample-clip.mp4')).status).toBe(404)
    fs.unlinkSync(path.join(videosDir, 'manifest.json'))
  })

  it('serves public .mp4, .webm, and .vtt with public cache headers', async () => {
    const app = buildApp()

    const mp4 = await request(app).get('/stream/sample-clip.mp4')
    expect(mp4.status).toBe(200)
    expect(mp4.headers['accept-ranges']).toBe('bytes')
    expect(mp4.headers['content-type']).toContain('video/mp4')
    expect(mp4.headers['x-content-type-options']).toBe('nosniff')
    expect(mp4.headers['cache-control']).toBe('public, max-age=86400, stale-while-revalidate=3600')

    const webm = await request(app).get('/stream/sample-clip.webm')
    expect(webm.status).toBe(200)
    expect(webm.headers['content-type']).toContain('video/webm')
    expect(webm.headers['cache-control']).toBe('public, max-age=86400, stale-while-revalidate=3600')

    const vtt = await request(app).get('/stream/sample-captions.vtt')
    expect(vtt.status).toBe(200)
    expect(vtt.headers['content-type']).toContain('text/vtt')
    expect(vtt.headers['cache-control']).toBe('public, max-age=86400, stale-while-revalidate=3600')
  })

  it('enforces manifest courseId authorization for enrolled assets and ignores ?courseId=', async () => {
    testFindFirstMock.mockResolvedValue({ id: 'course-paid-1' })

    // Unauthenticated without ?courseId= still returns 401
    const unauth = await request(buildApp()).get('/stream/paid-lesson.mp4')
    expect(unauth.status).toBe(401)
    expect(unauth.headers['cache-control']).toBe('private, no-store')
    expect(unauth.headers['pragma']).toBe('no-cache')
    expect(unauth.headers['vary']).toBe('Authorization, Cookie')
    expect(testFindFirstMock).not.toHaveBeenCalled()

    // Spoofed ?courseId=other-enrolled-course is ignored
    enrollmentFindFirstMock.mockResolvedValue(null)
    const spoofed = await request(
      buildApp({ userId: 'u-1', email: 'u1@test.com', role: 'STUDENT' })
    ).get('/stream/paid-lesson.mp4?courseId=other-enrolled-course')
    expect(spoofed.status).toBe(403)
    expect(enrollmentFindFirstMock).toHaveBeenCalledWith({
      where: { userId: 'u-1', courseId: 'course-paid-1', status: 'ACTIVE' },
      select: { id: true },
    })

    // Active enrolled user succeeds with private, no-store
    enrollmentFindFirstMock.mockResolvedValue({ id: 'enr-1' })
    const enrolled = await request(
      buildApp({ userId: 'u-1', email: 'u1@test.com', role: 'STUDENT' })
    )
      .get('/stream/paid-lesson.mp4')
      .set('Range', 'bytes=0-9')
    expect(enrolled.status).toBe(206)
    expect(enrolled.headers['cache-control']).toBe('private, no-store')
    expect(enrolled.headers['pragma']).toBe('no-cache')
    expect(enrolled.headers['vary']).toBe('Authorization, Cookie')

    // ADMIN and SUPERADMIN bypass enrollment lookup
    enrollmentFindFirstMock.mockClear()
    const adminRes = await request(
      buildApp({ userId: 'admin-1', email: 'a@test.com', role: 'ADMIN' })
    ).get('/stream/paid-lesson.mp4')
    expect(adminRes.status).toBe(200)
    expect(adminRes.headers['cache-control']).toBe('private, no-store')

    const superAdminRes = await request(
      buildApp({ userId: 'sa-1', email: 'sa@test.com', role: 'SUPERADMIN' })
    ).get('/stream/paid-lesson.mp4')
    expect(superAdminRes.status).toBe(200)
    expect(superAdminRes.headers['cache-control']).toBe('private, no-store')
    expect(enrollmentFindFirstMock).not.toHaveBeenCalled()

    // Unpublished or missing course returns 404
    testFindFirstMock.mockResolvedValue(null)
    const missingCourse = await request(
      buildApp({ userId: 'admin-1', email: 'a@test.com', role: 'ADMIN' })
    ).get('/stream/paid-lesson.mp4')
    expect(missingCourse.status).toBe(404)
  })

  it('handles RFC 9110 Range edge cases, zero-byte files, and HEAD without read streams', async () => {
    const app = buildApp()

    const partial = await request(app)
      .get('/stream/sample-clip.mp4')
      .set('Range', 'bytes=0-9')
    expect(partial.status).toBe(206)
    expect(partial.headers['content-range']).toBe(`bytes 0-9/${sampleContent.length}`)
    expect(partial.headers['content-length']).toBe('10')

    const openEnded = await request(app)
      .get('/stream/sample-clip.mp4')
      .set('Range', 'bytes=30-')
    expect(openEnded.status).toBe(206)
    expect(openEnded.headers['content-range']).toBe(`bytes 30-35/${sampleContent.length}`)
    expect(openEnded.headers['content-length']).toBe('6')

    const suffix = await request(app)
      .get('/stream/sample-clip.mp4')
      .set('Range', 'bytes=-5')
    expect(suffix.status).toBe(206)
    expect(suffix.headers['content-range']).toBe(`bytes 31-35/${sampleContent.length}`)
    expect(suffix.headers['content-length']).toBe('5')

    expect((await request(app).get('/stream/sample-clip.mp4').set('Range', 'bytes=-')).status).toBe(
      416
    )
    expect(
      (await request(app).get('/stream/sample-clip.mp4').set('Range', 'bytes=-0')).status
    ).toBe(416)
    expect(
      (await request(app).get('/stream/sample-clip.mp4').set('Range', 'bytes=0-1, 4-5')).status
    ).toBe(416)

    const oob = await request(app)
      .get('/stream/sample-clip.mp4')
      .set('Range', 'bytes=999-1200')
    expect(oob.status).toBe(416)
    expect(oob.headers['content-range']).toBe(`bytes */${sampleContent.length}`)

    const emptyOk = await request(app).get('/stream/empty-clip.mp4')
    expect(emptyOk.status).toBe(200)
    expect(emptyOk.headers['content-length']).toBe('0')

    const emptyRange = await request(app)
      .get('/stream/empty-clip.mp4')
      .set('Range', 'bytes=0-0')
    expect(emptyRange.status).toBe(416)
    expect(emptyRange.headers['content-range']).toBe('bytes */0')

    const streamSpy = jest.spyOn(fs, 'createReadStream')
    const headFull = await request(app).head('/stream/sample-clip.mp4')
    expect(headFull.status).toBe(200)
    expect(headFull.headers['content-length']).toBe(String(sampleContent.length))

    const headPartial = await request(app)
      .head('/stream/sample-clip.mp4')
      .set('Range', 'bytes=0-9')
    expect(headPartial.status).toBe(206)
    expect(headPartial.headers['content-range']).toBe(`bytes 0-9/${sampleContent.length}`)
    expect(headPartial.headers['content-length']).toBe('10')
    expect(streamSpy).not.toHaveBeenCalled()
    streamSpy.mockRestore()
  })

  it('blocks symlinked media files escaping uploads/videos', async () => {
    const res = await request(buildApp()).get('/stream/escape-clip.mp4')
    expect(res.status).toBe(403)
  })

  it('redirects enrolled S3 assets via short-lived presigned URL even when S3_PUBLIC_ENDPOINT is set', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'ak-test'
    process.env.AWS_SECRET_ACCESS_KEY = 'sk-test'
    process.env.S3_BUCKET = 'lh-videos'
    process.env.S3_PUBLIC_ENDPOINT = 'https://cdn.example.com'

    testFindFirstMock.mockResolvedValue({ id: 'course-paid-1' })
    enrollmentFindFirstMock.mockResolvedValue({ id: 'enr-1' })

    const paidRedirect = await request(
      buildApp({ userId: 'u-1', email: 'u1@test.com', role: 'STUDENT' })
    ).get('/stream/cloud-paid.mp4')
    expect(paidRedirect.status).toBe(302)
    expect(paidRedirect.headers.location).toBe('https://r2.example.com/signed-video.mp4?sig=abc')
    expect(paidRedirect.headers['cache-control']).toBe('private, no-store')
    expect(paidRedirect.headers['pragma']).toBe('no-cache')
    expect(paidRedirect.headers['vary']).toContain('Authorization')
    expect(paidRedirect.headers['vary']).toContain('Cookie')
    expect(paidRedirect.headers['x-content-type-options']).toBe('nosniff')
    expect(getSignedUrlMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      expiresIn: 300,
    })

    getSignedUrlMock.mockClear()
    const publicRedirect = await request(buildApp()).get('/stream/cloud-public.mp4')
    expect(publicRedirect.status).toBe(302)
    expect(publicRedirect.headers.location).toBe('https://cdn.example.com/public/showcase.mp4')
    expect(publicRedirect.headers['cache-control']).toBe('public, max-age=3600')
    expect(publicRedirect.headers['x-content-type-options']).toBe('nosniff')
    expect(getSignedUrlMock).not.toHaveBeenCalled()

    // Unsafe http:// public endpoint not matching configured S3_ENDPOINT is blocked (502)
    process.env.S3_PUBLIC_ENDPOINT = 'http://evil-insecure.example.com'
    const blockedHttp = await request(buildApp()).get('/stream/cloud-public.mp4')
    expect(blockedHttp.status).toBe(502)

    // Matching configured MinIO endpoint origin is allowed for http://
    process.env.S3_ENDPOINT = 'http://localhost:9000'
    process.env.S3_PUBLIC_ENDPOINT = 'http://localhost:9000/lh-public'
    const minioRedirect = await request(buildApp()).get('/stream/cloud-public.mp4')
    expect(minioRedirect.status).toBe(302)
    expect(minioRedirect.headers.location).toBe('http://localhost:9000/lh-public/public/showcase.mp4')

    delete process.env.S3_PUBLIC_ENDPOINT
    delete process.env.S3_ENDPOINT
    const publicPresigned = await request(buildApp()).get('/stream/cloud-public.mp4')
    expect(publicPresigned.status).toBe(302)
    expect(getSignedUrlMock).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      expiresIn: 900,
    })
  })

  it('mounts dedicated streamRateLimit after optionalAuth and before streamMediaAsset in media.routes.ts', () => {
    const stack = (
      mediaRouter as unknown as {
        stack: Array<{
          route?: {
            path: string
            stack: Array<{ handle: RequestHandler }>
          }
        }>
      }
    ).stack
    const streamLayer = stack.find(layer => layer.route?.path === '/stream/:assetId')
    expect(streamLayer).toBeDefined()
    const handlers = streamLayer!.route!.stack.map(entry => entry.handle)
    expect(handlers).toHaveLength(3)
    expect(handlers[0]).toBe(optionalAuth)
    expect(handlers[1]).not.toBe(optionalAuth)
    expect(handlers[1]).not.toBe(streamMediaAsset)
    expect(handlers[2]).toBe(streamMediaAsset)
  })
})
