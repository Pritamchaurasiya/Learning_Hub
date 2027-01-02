import express from 'express'
import type { Request, Response } from 'express'
import { uploadsGuard } from '../middleware/uploadsGuard'

function invokeGuard(method: string, url: string): { status: number; body: unknown; nextCalled: boolean; headers: Record<string, string> } {
  let status = 200
  let body: unknown = undefined
  let nextCalled = false
  const headers: Record<string, string> = {}

  const req = { method, url } as Request
  const res = {
    setHeader: (key: string, value: string) => {
      headers[key.toLowerCase()] = value
    },
    status: (code: number) => {
      status = code
      return res
    },
    json: (payload: unknown) => {
      body = payload
      return res
    },
  } as unknown as Response

  uploadsGuard(req, res, () => {
    nextCalled = true
  })

  return { status, body, nextCalled, headers }
}

describe('uploadsGuard middleware (R-1)', () => {
  it('allows public avatar, course, image, and thumbnail assets', () => {
    expect(invokeGuard('GET', '/avatars/u1.png').nextCalled).toBe(true)
    expect(invokeGuard('HEAD', '/courses/thumb.webp').nextCalled).toBe(true)
    expect(invokeGuard('GET', '/images/banner.jpg').nextCalled).toBe(true)
    expect(invokeGuard('GET', '/thumbnails/lesson-1.webp').nextCalled).toBe(true)
    // LocalDiskProvider nested `uploads/avatars/...` key layout
    expect(invokeGuard('GET', '/uploads/avatars/safe.png').nextCalled).toBe(true)
  })

  it('blocks private video streams, manifests, documents, and test attachments', () => {
    const blockedUrls = [
      '/videos/paid.mp4',
      '/videos/manifest.json',
      '/VIDEOS/paid.mp4',
      '/uploads/videos/paid.mp4',
      '/avatars/manifest.json',
      '/documents/syllabus.pdf',
      '/tests/exam-sheet.pdf',
      '/private/export.zip',
      '/temp/cache.bin',
    ]

    for (const url of blockedUrls) {
      const result = invokeGuard('GET', url)
      expect(result.nextCalled).toBe(false)
      expect(result.status).toBe(403)
      expect(result.headers['cache-control']).toBe('no-store')
      expect(result.headers['x-content-type-options']).toBe('nosniff')
    }
  })

  it('blocks encoded bypasses, traversals, backslashes, dotfiles, and malformed paths', () => {
    expect(invokeGuard('GET', '/%76ideos/paid.mp4').status).toBe(403)
    expect(invokeGuard('GET', '/%2576ideos/paid.mp4').status).toBe(403)
    expect(invokeGuard('GET', '/%25252576ideos/paid.mp4').status).toBe(400)
    expect(invokeGuard('GET', '/%E0%A4%A').status).toBe(400)
    expect(invokeGuard('GET', '/avatars/../../.env').status).toBe(403)
    expect(invokeGuard('GET', '/avatars/%2e%2e/videos/paid.mp4').status).toBe(403)
    expect(invokeGuard('GET', '/avatars\\..\\videos\\paid.mp4').status).toBe(403)
    expect(invokeGuard('GET', '/avatars/.hidden.png').status).toBe(403)
    expect(invokeGuard('GET', '/avatars/bad%00.png').status).toBe(403)
    expect(invokeGuard('GET', '/uploads/uploads/avatars/too-deep.png').status).toBe(403)
    expect(invokeGuard('GET', '/').status).toBe(403)
  })

  it('rejects non-GET/HEAD methods', () => {
    expect(invokeGuard('POST', '/avatars/u1.png').status).toBe(405)
    expect(invokeGuard('DELETE', '/avatars/u1.png').status).toBe(405)
  })

  it('works cleanly when mounted in an Express app before static middleware', async () => {
    const app = express()
    app.use('/uploads', uploadsGuard, (_req, res) => {
      res.status(200).send('served')
    })

    const server = await new Promise<import('node:http').Server>(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s))
    })

    try {
      const addr = server.address() as import('node:net').AddressInfo
      const base = `http://127.0.0.1:${addr.port}`
      const blocked = await fetch(`${base}/uploads/videos/manifest.json`)
      expect(blocked.status).toBe(403)
      const allowed = await fetch(`${base}/uploads/avatars/ok.png`)
      expect(allowed.status).toBe(200)
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})
