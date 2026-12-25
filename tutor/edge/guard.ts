export type Bucket = { tokens: number; at: number }
export function consume(old: Bucket | undefined, now: number, burst = 20, rate = 2) {
  const tokens = old
    ? Math.min(burst, old.tokens + (Math.max(0, now - old.at) * rate) / 1000)
    : burst
  return {
    allowed: tokens >= 1,
    bucket: { tokens: Math.max(0, tokens >= 1 ? tokens - 1 : tokens), at: now },
  }
}
const buckets = new Map<string, Bucket>()
const decode = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0))
let cached: { key: CryptoKey; until: number; origin: string } | undefined
async function verify(token: string, origin: string) {
  if (token.length > 1600) return false
  const parts = token.split('.')
  if (parts.length !== 3) return false
  const [h, p, s] = parts
  try {
    if (JSON.parse(new TextDecoder().decode(decode(h))).alg !== 'EdDSA') return false
    const claims = JSON.parse(new TextDecoder().decode(decode(p)))
    if (
      claims.aud !== 'studio' ||
      claims.iss !== 'learninghub' ||
      typeof claims.exp !== 'number' ||
      claims.exp * 1000 <= Date.now() ||
      !claims.sub
    )
      return false
    if (!cached || cached.until < Date.now() || cached.origin !== origin) {
      // Workers accepts manual or follow. Keep redirects visible and reject every non-200.
      const response = await fetch(origin + '/api/studio/key', {
        redirect: 'manual',
      })
      if (response.status !== 200) return false
      const key = await crypto.subtle.importKey(
        'jwk',
        (await response.json()) as JsonWebKey,
        'Ed25519',
        false,
        ['verify'],
      )
      cached = { key, origin, until: Date.now() + 300000 }
    }
    return await crypto.subtle.verify(
      'Ed25519',
      cached.key,
      decode(s),
      new TextEncoder().encode(h + '.' + p),
    )
  } catch {
    return false
  }
}
export async function guard(request: Request, origin: string) {
  const { pathname } = new URL(request.url)
  if (!pathname.startsWith('/api/studio/') && !pathname.startsWith('/api/v1/ai/tutor')) return
  const ip = request.headers.get('cf-connecting-ip') ?? 'local'
  const expensive =
    pathname === '/api/studio/coach' ||
    pathname === '/api/studio/papers' ||
    pathname === '/api/studio/discover' ||
    pathname.endsWith('/stream') ||
    pathname.endsWith('/tutor')
  const key = (expensive ? 'chat:' : 'study:') + ip
  const state = consume(
    buckets.get(key),
    Date.now(),
    expensive ? 5 : 20,
    expensive ? 1 / 12 : 2,
  )
  if (buckets.size >= 8192 && !buckets.has(key)) buckets.delete(buckets.keys().next().value!)
  buckets.set(key, state.bucket)
  if (!state.allowed)
    return Response.json(
      { error: 'Slow down and retry.' },
      {
        status: 429,
        headers: {
          'Retry-After': expensive ? '12' : '1',
          'Cache-Control': 'no-store',
        },
      },
    )
  if (
    !pathname.startsWith('/api/studio/') ||
    ['session', 'health', 'key'].includes(pathname.slice('/api/studio/'.length))
  )
    return
  const token = request.headers
    .get('cookie')
    ?.match(/(?:^|;\s*)__Secure-lh_studio=([^;]+)/)?.[1]
  if (!token || !(await verify(token, origin)))
    return Response.json(
      { error: 'Please reconnect to your study session.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
}
