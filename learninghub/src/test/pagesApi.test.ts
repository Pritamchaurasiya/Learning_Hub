import { afterEach, describe, expect, it, vi } from 'vitest'
import { onRequest } from '../../functions/api/[[path]]'

const url = 'https://learninghub-385.pages.dev/api/v1/health'
const env = { LEARNINGHUB_BACKEND_ORIGIN: 'https://api.example.org/' }

describe('Pages API routing', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('returns a machine-readable service error without an upstream', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await onRequest({ request: new Request(url), env: {} })
    expect(res.status).toBe(503)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toMatchObject({ code: 'BACKEND_NOT_CONFIGURED' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([
    'invalid',
    'http://api.example.org',
    'https://name@api.example.org',
    'https://api.example.org/path',
    'https://api.example.org/?query=1',
    'https://api.example.org/#fragment',
    new URL(url).origin,
  ])('rejects an invalid or recursive origin %s before forwarding', async origin => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const res = await onRequest({
      request: new Request(url),
      env: { LEARNINGHUB_BACKEND_ORIGIN: origin },
    })
    expect(res.status).toBe(500)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('preserves request bodies, query, session headers, status and cookies without caching', async () => {
    const request = new Request('https://learninghub-385.pages.dev/api/v1/questions?offset=2', {
      method: 'POST',
      body: '{"answer":2}',
      headers: {
        cookie: 'session=fixture',
        'x-csrf-token': 'fixture',
        'x-forwarded-for': 'untrusted',
      },
    })
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(
        { ok: true },
        {
          status: 201,
          headers: { 'Set-Cookie': 'session=next; HttpOnly', 'Cache-Control': 'public' },
        }
      )
    )
    vi.stubGlobal('fetch', fetchMock)
    const res = await onRequest({ request, env })
    const [target] = fetchMock.mock.calls[0]
    expect(target.url).toBe('https://api.example.org/api/v1/questions?offset=2')
    expect(target.method).toBe('POST')
    expect(target.redirect).toBe('manual')
    expect(await target.text()).toBe('{"answer":2}')
    expect(target.headers.get('cookie')).toBe('session=fixture')
    expect(target.headers.get('x-csrf-token')).toBe('fixture')
    expect(target.headers.get('x-forwarded-for')).toBeNull()
    expect(target.headers.get('x-forwarded-host')).toBe('learninghub-385.pages.dev')
    expect(res.status).toBe(201)
    expect(res.headers.get('set-cookie')).toBe('session=next; HttpOnly')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ ok: true })
  })

  it('keeps relative redirects on the public origin', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(null, { status: 308, headers: { location: 'health/' } }))
    )
    const res = await onRequest({ request: new Request(url), env })
    expect(res.status).toBe(308)
    expect(res.headers.get('location')).toBe(url + '/')
  })

  it.each([
    new Response('<html>Homepage</html>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    }),
    Response.redirect('https://other.example.org', 307),
    new Error('internal details'),
  ])('rejects unexpected upstream responses and masks connection errors', async upstream => {
    const fetchMock =
      upstream instanceof Error
        ? vi.fn().mockRejectedValue(upstream)
        : vi.fn().mockResolvedValue(upstream)
    vi.stubGlobal('fetch', fetchMock)
    const res = await onRequest({ request: new Request(url), env })
    expect(res.status).toBe(502)
    expect(res.headers.get('location')).toBeNull()
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect((await res.json()).message).not.toContain('internal details')
  })
})
