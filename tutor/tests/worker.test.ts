import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { Miniflare, Response as WorkerResponse } from 'miniflare'
import ts from 'typescript'

test('Workers accepts a signed studio session and rejects redirects and invalid signatures', async (t) => {
  process.env.JWT_SECRET = randomBytes(48).toString('hex')
  process.env.DATABASE_URL = 'postgresql://postgres@127.0.0.1:56439/postgres'
  delete process.env.TUTOR_LOCAL
  const { api } = await import('../server/api')
  const site = 'https://learninghub-385.pages.dev'
  const session = await api.request('/api/studio/session', {
    method: 'POST',
    headers: { origin: site, 'content-type': 'application/json' },
    body: '{}',
  })
  assert.equal(session.status, 200)
  const cookie = session.headers.get('set-cookie')!.split(';')[0]
  assert.match(cookie, /^__Secure-lh_studio=/)
  const source = await readFile(new URL('../edge/guard.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  })
  const contents =
    outputText +
    `
    export default {
      async fetch(req) {
        return (await guard(req, 'https://api.example.org')) ?? new Response(null, {status:204})
      }
    }`
  let redirect = true
  let requests = 0
  const runtime = new Miniflare({
    workers: [
      {
        config: {
          name: 'studio',
          compatibilityDate: '2026-10-10',
          manifest: {
            mainModule: 'guard.mjs',
            modulesRoot: process.cwd(),
            modules: { 'guard.mjs': { type: 'esm', contents } },
          },
        },
        dev: {
          outboundService: {
            type: 'fetcher',
            async handler(req) {
              requests++
              assert.equal(req.url, 'https://api.example.org/api/studio/key')
              if (redirect) return WorkerResponse.redirect('https://api.example.org/other', 302)
              const key = await api.request('/api/studio/key')
              return WorkerResponse.json(await key.json())
            },
          },
        },
      },
    ],
  })
  t.after(() => runtime.dispose())
  const check = async (value: string) =>
    (
      await runtime.dispatchFetch(site + '/api/studio/plan', {
        headers: { cookie: value },
      })
    ).status
  assert.equal(await check(cookie), 401)
  assert.equal(requests, 1)
  redirect = false
  assert.equal(await check(cookie), 204)
  assert.equal(await check(cookie), 204)
  assert.equal(await check(cookie.slice(0, -6) + 'AAAAAA'), 401)
  assert.equal(requests, 2)
})
