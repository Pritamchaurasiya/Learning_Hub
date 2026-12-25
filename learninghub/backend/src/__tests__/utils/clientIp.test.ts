import crypto from 'node:crypto'
import type { Request } from 'express'
import { getClientIp, getClientIpKey } from '../../utils/clientIp'

const SECRET = 'a'.repeat(48)

function sign(ip: string, ts: number, secret = SECRET): Record<string, string> {
  const tsStr = ts.toString()
  const sig = crypto.createHmac('sha256', secret).update(`${tsStr}.${ip}`).digest('hex')
  return {
    'x-lh-client-ip': ip,
    'x-lh-proxy-ts': tsStr,
    'x-lh-proxy-sig': sig,
  }
}

function mockReq(headers: Record<string, string | string[]>, ip = '198.51.100.10'): Request {
  return {
    headers,
    ip,
    socket: { remoteAddress: ip },
  } as unknown as Request
}

describe('getClientIp (HMAC-signed Cloudflare Pages proxy header)', () => {
  const original = process.env.LEARNINGHUB_PROXY_SECRET

  beforeEach(() => {
    process.env.LEARNINGHUB_PROXY_SECRET = SECRET
  })

  afterAll(() => {
    if (original === undefined) delete process.env.LEARNINGHUB_PROXY_SECRET
    else process.env.LEARNINGHUB_PROXY_SECRET = original
  })

  it('returns the signed IPv4 visitor address when HMAC and timestamp are valid', () => {
    const req = mockReq(sign('203.0.113.42', Date.now()))
    expect(getClientIp(req)).toBe('203.0.113.42')
  })

  it('returns the signed IPv6 visitor address when HMAC and timestamp are valid', () => {
    const req = mockReq(sign('2001:db8::1', Date.now()))
    expect(getClientIp(req)).toBe('2001:db8::1')
  })

  it('falls back to req.ip when secret is unset or shorter than 32 chars', () => {
    const headers = sign('203.0.113.42', Date.now())
    delete process.env.LEARNINGHUB_PROXY_SECRET
    expect(getClientIp(mockReq(headers))).toBe('198.51.100.10')

    process.env.LEARNINGHUB_PROXY_SECRET = 'too-short'
    expect(getClientIp(mockReq(headers))).toBe('198.51.100.10')
  })

  it('rejects a tampered signature or mismatched secret', () => {
    const headers = sign('203.0.113.42', Date.now(), 'b'.repeat(48))
    expect(getClientIp(mockReq(headers))).toBe('198.51.100.10')

    const tampered = { ...sign('203.0.113.42', Date.now()), 'x-lh-client-ip': '203.0.113.99' }
    expect(getClientIp(mockReq(tampered))).toBe('198.51.100.10')
  })

  it('returns the normalized IPv6 address and masks /56 subnets for rate-limit keys', () => {
    const upperReq = mockReq(sign('2001:DB8:0:1::ABCD', Date.now()))
    expect(getClientIp(upperReq)).toBe('2001:db8:0:1::abcd')
    const rotatedReq = mockReq(sign('2001:db8:0:1::ffff', Date.now()))
    expect(getClientIpKey(upperReq)).toBe(getClientIpKey(rotatedReq))
  })

  it('unwraps IPv4-mapped IPv6 addresses to plain IPv4', () => {
    expect(getClientIp(mockReq(sign('::ffff:203.0.113.42', Date.now())))).toBe('203.0.113.42')
  })

  it('rejects stale (>60s past) and far-future (>5s future) timestamps', () => {
    expect(getClientIp(mockReq(sign('203.0.113.42', Date.now() - 61_000)))).toBe('198.51.100.10')
    expect(getClientIp(mockReq(sign('203.0.113.42', Date.now() + 6_000)))).toBe('198.51.100.10')
  })

  it('rejects invalid IP strings and array headers', () => {
    expect(getClientIp(mockReq(sign('not-an-ip', Date.now())))).toBe('198.51.100.10')
    const valid = sign('203.0.113.42', Date.now())
    expect(
      getClientIp(mockReq({ ...valid, 'x-lh-client-ip': ['203.0.113.42', '203.0.113.1'] }))
    ).toBe('198.51.100.10')
    expect(
      getClientIp(mockReq({ ...valid, 'x-lh-proxy-ts': [valid['x-lh-proxy-ts'], '0'] }))
    ).toBe('198.51.100.10')
    expect(
      getClientIp(mockReq({ ...valid, 'x-lh-proxy-sig': [valid['x-lh-proxy-sig'], 'bad'] }))
    ).toBe('198.51.100.10')
  })
})
