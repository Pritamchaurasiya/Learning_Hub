import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite-pgvector'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { randomBytes } from 'node:crypto'
import { gzip } from 'node:zlib'
import { promisify } from 'node:util'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, sep, extname } from 'node:path'
import { migrate } from './migrate'

export async function isolated(port: number) {
  process.env.TUTOR_LOCAL = '1'
  process.env.JWT_SECRET = randomBytes(32).toString('hex')
  process.env.DATABASE_URL = process.env.DIRECT_URL =
    'postgresql://postgres@127.0.0.1:' + port + '/postgres'
  delete process.env.TUTOR_QUEUE_URL
  delete process.env.CF_AI_TOKEN
  const db = await PGlite.create({ extensions: { vector } })
  const server = new PGLiteSocketServer({ db, host: '127.0.0.1', port })
  await server.start()
  await migrate()
  return async () => {
    await (await import('../server/db')).pool.end()
    await server.stop()
    await db.close()
  }
}
if (process.argv[1]?.endsWith('local.ts')) {
  const close = await isolated(56438)
  const { serve } = await import('../server/node')
  const mime: Record<string, string> = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain',
  }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      if (url.pathname.startsWith('/api/studio/')) return await serve(req, res)
      if (!url.pathname.startsWith('/studio/')) {
        res.writeHead(302, { location: '/studio/' }).end()
        return
      }
      const file = resolve('out', url.pathname.slice(8) || 'index.html')
      if (!file.startsWith(resolve('out') + sep)) throw new Error()
      const body = await readFile(file)
      const type = mime[extname(file)] ?? 'application/octet-stream'
      const compress = type.startsWith('text/') && req.headers['accept-encoding']?.includes('gzip')
      const payload = compress ? await promisify(gzip)(body) : body
      res
        .writeHead(200, {
          'Content-Type': type,
          'Cache-Control': url.pathname.startsWith('/studio/_next/static/')
            ? 'public, max-age=31536000, immutable'
            : 'no-cache',
          Vary: 'Accept-Encoding',
          ...(compress ? { 'Content-Encoding': 'gzip' } : {}),
        })
        .end(payload)
    } catch {
      res.writeHead(404).end()
    }
  }).listen(3210, '127.0.0.1', () => console.log('http://127.0.0.1:3210/studio/'))
  process.once('SIGINT', async () => {
    server.close()
    await close()
  })
}
