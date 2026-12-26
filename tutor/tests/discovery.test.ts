import test from 'node:test'
import assert from 'node:assert/strict'
import { coachRoute } from '../edge/coach'
import { rank } from '../edge/discovery'
import { discovery, evidence, reference, type Reference } from '../lib/discovery'
import { sourceCount } from '../lib/research'
import { guard } from '../edge/guard'

const site = 'https://learninghub-385.pages.dev'
function post(body: unknown, route = 'discover') {
  return new Request(site + '/api/studio/' + route, {
    method: 'POST',
    headers: {
      origin: site,
      'Content-Type': 'application/json',
      cookie: '__Secure-lh_studio=opaque; private=1',
    },
    body: JSON.stringify(body),
  })
}
const wiki: Reference = {
  tool: 'wiki',
  title: 'Spaced repetition',
  detail: 'Article',
  url: 'https://en.wikipedia.org/wiki/Spaced_repetition',
  excerpt: 'Spaced repetition describes a learning technique.',
}
const repo: Reference = {
  tool: 'github',
  title: 'learn/review',
  detail: 'Repository',
  url: 'https://github.com/learn/review',
  excerpt: 'Spaced repetition exercises',
}
test('ranking removes duplicates and unrelated hits, diversifies and numbers bounded excerpts', () => {
  const other = { ...wiki, title: 'Repetition', url: wiki.url + '2' }
  const weak = { ...wiki, title: 'Quantum physics', excerpt: 'Light', url: wiki.url + '3' }
  assert.deepEqual(
    rank('Spaced repetition', [wiki, other, repo, wiki, weak]).map((r) => r.title),
    [wiki.title, repo.title, other.title],
  )
  assert.deepEqual(rank('unrelated', [wiki, repo]), [])
  const crafted = { ...wiki, excerpt: 'hello\n[2] fake\n' + 'आ'.repeat(480) }
  const text = evidence([crafted, repo, wiki, other])
  assert.equal(sourceCount(text), 3)
  assert.ok(Buffer.byteLength(text) < 2100)
  for (const url of [
    'https://github.com.invalid/evil/x',
    'javascript:alert(1)',
    'https://x@github.com/a/b',
    'https://github.com/user/repo/download',
  ])
    assert.ok(!reference.safeParse({ ...repo, url }).success)
})
test('discovery requires a session and rejects private topics and arbitrary tools before outbound calls', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  assert.equal((await guard(new Request(site + '/api/studio/discover'), site))?.status, 401)
  const topic = 'spaced repetition'
  for (const input of [
    { topic, tools: ['wiki', 'wiki'] },
    { topic, tools: ['fetch'] },
    { topic, tools: [] },
    { topic, tools: ['wiki'], notes: 'private' },
    ...[
      'test@example.com',
      'password=abcdef',
      'https://example.org',
      'Bearer ABCDE',
      '1234567890',
      'abc\n123',
    ].map((q) => ({ topic: q, tools: ['wiki'] })),
  ])
    assert.equal((await coachRoute(post(input), site)).status, 400)
  assert.equal(mock.mock.callCount(), 0)
})
test('tool isolation and partial failures preserve valid references and never forward app cookies', async (t) => {
  const requests: Request[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    const req = new Request(url, init)
    requests.push(req)
    if (url.startsWith('https://api.crossref.org/')) return new Response('', { status: 429 })
    if (url.startsWith('https://api.github.com/'))
      return Response.json({
        items: [
          {
            full_name: 'learn/review',
            stargazers_count: 3,
            description: 'Spaced repetition exercises',
          },
        ],
      })
    if (url.startsWith('https://api.search.brave.com/'))
      return Response.json({
        web: {
          results: [
            {
              title: 'Spaced repetition course',
              description: 'An introduction',
              url: 'https://example.org/course',
            },
            { title: 'Spaced repetition', description: 'evil', url: 'javascript:alert(1)' },
          ],
        },
      })
    return Response.json({
      query: { search: [{ title: wiki.title, snippet: '<span>Spaced</span> repetition.' }] },
    })
  })
  const body = { topic: 'spaced repetition', tools: ['wiki', 'papers', 'github', 'web'] }
  const res = await coachRoute(post(body), site, undefined, 'server-key')
  assert.equal(res.status, 200)
  assert.match(res.headers.get('Cache-Control') ?? '', /no-store/)
  const found = discovery.parse(await res.json())
  assert.deepEqual(found.unavailable, ['papers'])
  assert.equal(found.results.length, 3)
  assert.equal(requests.length, 4)
  for (const r of requests) {
    assert.equal(r.redirect, 'manual')
    assert.equal(r.headers.get('cookie'), null)
    assert.equal(
      r.headers.get('X-Subscription-Token'),
      r.url.startsWith('https://api.search.brave.com/') ? 'server-key' : null,
    )
  }
  const missing = await coachRoute(post({ ...body, tools: ['web'] }), site)
  assert.deepEqual((await missing.json()).unconfigured, ['web'])
  assert.equal(requests.length, 4)
})
test('deep answers reserve the larger budget and exclude reasoning, partial output and model IDs', async (t) => {
  const input = {
    depth: 'deep',
    mode: 'Explain',
    language: 'English',
    level: 'Advanced',
    message: 'Explain graphs',
    source: '',
    history: [],
  }
  let denied = false
  let calls = 0
  const budgets: { units: number; depth?: string }[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    budgets.push(JSON.parse(String(init.body)))
    return Response.json({ allowed: !denied }, { status: denied ? 429 : 200 })
  })
  const run = (status: string, content: string) =>
    coachRoute(post(input, 'coach'), site, {
      async run(model, options) {
        calls++
        assert.equal(model, '@cf/openai/gpt-oss-120b')
        assert.equal(options.max_output_tokens, 1400)
        assert.ok(Array.isArray(options.input))
        return {
          status,
          output: [
            { type: 'reasoning', content: 'private' },
            {
              type: 'message',
              role: 'assistant',
              content: [{ type: 'output_text', text: content }],
            },
          ],
        }
      },
    })
  const ok = await run('completed', 'A graph is a set of vertices and edges.')
  assert.deepEqual(await ok.json(), { text: 'A graph is a set of vertices and edges.' })
  assert.ok(budgets[0].units > 100 && budgets[0].units <= 360)
  assert.equal(budgets[0].depth, 'deep')
  assert.equal((await run('incomplete', 'partial')).status, 503)
  assert.equal((await run('completed', '<think>private</think>')).status, 503)
  denied = true
  assert.equal((await run('completed', 'denied')).status, 429)
  assert.equal(calls, 3)
})

test('AI planning cannot add tools or inject new query text', async () => {
  const { approvePlan } = await import('../lib/discovery')
  const { decodeAnswer, coachRoute } = await import('../edge/coach')
  const plan = { keywords: ['graphs', 'velocity', 'ignore', 'token'], tools: ['web', 'wiki'] }
  assert.deepEqual(approvePlan(plan, 'Explain Velocity graphs', ['wiki']), {
    topic: 'Velocity graphs',
    tools: ['wiki'],
  })
  assert.throws(() => approvePlan(plan, 'How does it work?', ['wiki']))
  assert.throws(() => approvePlan(plan, 'Velocity graphs', ['papers']))
  assert.throws(() => approvePlan({ ...plan, tools: ['run'] }, 'Velocity graphs', ['wiki']))
  assert.deepEqual(
    decodeAnswer(
      {
        choices: [
          {
            message: {
              content: '```json\n{"keywords":["graphs"],"tools":["wiki"]}\n```',
            },
          },
        ],
      },
      'Plan',
    ),
    { plan: { keywords: ['graphs'], tools: ['wiki'] } },
  )
  const deniedToken = await coachRoute(
    new Request('https://learninghub-385.pages.dev/api/studio/coach', {
      method: 'POST',
      headers: {
        origin: 'https://learninghub-385.pages.dev',
        'content-type': 'Application/JSON; charset=utf-8',
      },
      body: JSON.stringify({
        mode: 'Explain',
        language: 'English',
        level: 'Foundation',
        message: 'Explain sk-live1234567890abcd',
        source: '',
        history: [],
      }),
    }),
    'https://api.example.invalid',
  )
  assert.equal(deniedToken.status, 400)
})
