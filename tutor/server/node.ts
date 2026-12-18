import type { IncomingMessage, ServerResponse } from 'node:http'
import { api } from './api'
// Keep Express's existing proxy handling and rate limiter. Pass only the studio surface to Hono.
export async function serve(req: IncomingMessage, res: ServerResponse) {
  const method = req.method ?? 'GET'
  if (!['GET', 'POST'].includes(method)) {
    res.writeHead(405).end()
    return
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 4096) {
      res.writeHead(413).end()
      return
    }
    chunks.push(chunk)
  }
  const headers = new Headers()
  for (const name of ['content-type', 'cookie', 'origin']) {
    const value = req.headers[name]
    if (typeof value === 'string') headers.set(name, value)
  }
  const response = await api.request('http://localhost' + req.url, {
    method,
    headers,
    body: method === 'POST' ? Buffer.concat(chunks).toString('utf8') : undefined,
  })
  res.statusCode = response.status
  response.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(Buffer.from(await response.arrayBuffer()))
}
