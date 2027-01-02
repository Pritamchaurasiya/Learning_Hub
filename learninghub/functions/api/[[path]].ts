import { coachRoute, type Inference } from '../../../tutor/edge/coach'
import { guard } from '../../../tutor/edge/guard'

interface PagesContext {
  request: Request
  env: {
    LEARNINGHUB_BACKEND_ORIGIN?: string
    LEARNINGHUB_PROXY_SECRET?: string
    TUTOR_AI?: Inference
    BRAVE_SEARCH_API_KEY?: string
  }
}

async function signClientIp(
  clientIp: string,
  secret: string
): Promise<{ ts: string; sig: string }> {
  const ts = Date.now().toString()
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(`${ts}.${clientIp}`))
  const sig = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  return { ts, sig }
}

function unavailable(status: number, code: string) {
  return Response.json(
    { status: 'error', code, message: 'The LearningHub API is temporarily unavailable.' },
    { status, headers: { 'Cache-Control': 'no-store' } }
  )
}

/** Route API and Socket.IO requests to an explicitly configured HTTPS origin. */
export async function onRequest({ request, env }: PagesContext): Promise<Response> {
  const origin = env.LEARNINGHUB_BACKEND_ORIGIN?.trim()
  if (!origin) return unavailable(503, 'BACKEND_NOT_CONFIGURED')

  const incoming = new URL(request.url)
  const isSocket = incoming.pathname.startsWith('/socket.io/')
  const upgrade = request.headers.get('upgrade')?.toLowerCase() === 'websocket'
  const clientOrigin = request.headers.get('origin')
  if ((upgrade && !isSocket) || (isSocket && clientOrigin && clientOrigin !== incoming.origin)) {
    return unavailable(403, 'SOCKET_ORIGIN_REJECTED')
  }

  let target: URL
  try {
    target = new URL(origin)
  } catch {
    return unavailable(500, 'BACKEND_CONFIGURATION_INVALID')
  }
  if (
    target.protocol !== 'https:' ||
    target.username ||
    target.password ||
    target.pathname !== '/' ||
    target.search ||
    target.hash ||
    target.hostname === incoming.hostname ||
    target.hostname.endsWith('.pages.dev')
  ) {
    return unavailable(500, 'BACKEND_CONFIGURATION_INVALID')
  }

  if (incoming.pathname === '/api/studio/allowance') {
    return new Response(null, { status: 404 })
  }
  const denied = await guard(request, target.origin)
  if (denied) return denied
  if (
    ['/api/studio/coach', '/api/studio/papers', '/api/studio/discover'].includes(incoming.pathname)
  ) {
    return coachRoute(request, target.origin, env.TUTOR_AI, env.BRAVE_SEARCH_API_KEY)
  }
  target.pathname = incoming.pathname
  target.search = incoming.search
  try {
    const headers = new Headers(request.headers)
    for (const name of [
      'host',
      'forwarded',
      'x-forwarded-for',
      'x-real-ip',
      'x-forwarded-port',
      'x-lh-client-ip',
      'x-lh-proxy-ts',
      'x-lh-proxy-sig',
    ]) {
      headers.delete(name)
    }
    headers.set('x-forwarded-host', incoming.host)
    headers.set('x-forwarded-proto', incoming.protocol.slice(0, -1))

    // Forward the edge-verified visitor IP using an HMAC signature when configured.
    const proxySecret = env.LEARNINGHUB_PROXY_SECRET?.trim()
    const cfIp = request.headers.get('cf-connecting-ip')?.trim()
    if (
      proxySecret &&
      proxySecret.length >= 32 &&
      cfIp &&
      cfIp.length <= 64 &&
      /^[0-9a-fA-F:.]+$/.test(cfIp)
    ) {
      const { ts, sig } = await signClientIp(cfIp, proxySecret)
      headers.set('x-lh-client-ip', cfIp)
      headers.set('x-lh-proxy-ts', ts)
      headers.set('x-lh-proxy-sig', sig)
    }

    // Keep credentials on the configured origin. Never follow an upstream redirect here.
    const init = {
      method: request.method,
      headers,
      body: request.body,
      duplex: 'half',
      redirect: 'manual' as const,
    }
    const response = await fetch(new Request(target.href, init))
    // A 101 response carries the live WebSocket. Rebuilding the Response drops the socket.
    if (isSocket && upgrade && response.status === 101) return response
    const outgoing = new Headers(response.headers)
    const location = outgoing.get('location')
    if (location) {
      const destination = new URL(location, target)
      if (destination.origin !== target.origin && destination.origin !== incoming.origin) {
        return unavailable(502, 'BACKEND_REDIRECT_REJECTED')
      }
      outgoing.set(
        'location',
        incoming.origin + destination.pathname + destination.search + destination.hash
      )
    } else if (outgoing.get('content-type')?.toLowerCase().includes('text/html')) {
      return unavailable(502, 'BACKEND_INVALID_RESPONSE')
    }

    outgoing.set('Cache-Control', 'no-store')
    return new Response(response.body, { status: response.status, headers: outgoing })
  } catch {
    return unavailable(502, 'BACKEND_UPSTREAM_UNAVAILABLE')
  }
}
