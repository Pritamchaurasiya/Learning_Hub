import { afterEach, describe, expect, it, vi } from 'vitest'
import { studyBook } from './offline'
import { coachLabel, exported, respond, topics, type Turn, type TutorOptions } from './study'

const settings: TutorOptions = { deep: true, autoBrief: true, autoQuiz: true, tools: ['wiki'] }
const wiki = {
  tool: 'wiki' as const,
  title: 'Spacing',
  excerpt: 'A learning strategy.',
  url: 'https://en.wikipedia.org/wiki/Spacing',
  detail: 'Excerpt',
}
const found = { results: [wiki], unavailable: [], unconfigured: [] }
const research = {
  studies: [{ source: 1, finding: 'Review over time.', limitation: 'Short account.' }],
  synthesis: 'Revisit the material.',
  uncertainty: 'Exact timing is uncertain.',
}
const previous: Turn = { q: 'Secret history', mode: 'Explain', source: coachLabel, text: 'private' }
const run = (options: TutorOptions = settings, signal = new AbortController().signal) =>
  respond(
    'Study habits',
    'Research',
    [previous],
    'English',
    'Advanced',
    '',
    signal,
    undefined,
    options
  )
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('research assistant', () => {
  it('limits discovery to the public topic, keeps AI grounded and offers a practice question', async () => {
    const quiz = {
      prompt: 'How often?',
      choices: ['A', 'B', 'C', 'D'],
      correct: 1,
      hint: 'Look at time.',
      why: 'Different sessions.',
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json(found))
      .mockResolvedValueOnce(Response.json({ research }))
      .mockResolvedValueOnce(Response.json({ quiz }))
    vi.stubGlobal('fetch', fetchMock)
    const reply = await run()
    expect(reply.quiz).toEqual(quiz)
    expect(reply.research).toEqual(research)
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body))
    expect(bodies[1]).toEqual({ topic: 'Study habits', tools: ['wiki'] })
    expect(bodies.slice(2).map(input => input.mode)).toEqual(['Research', 'Quiz'])
    for (const body of bodies.slice(2)) {
      expect(body.history).toEqual([])
      expect(body.depth).toBe('deep')
      expect(body.source).toContain('[1] Wikipedia')
      expect(body.source).not.toContain('private')
    }
    const markdown = exported({ id: 'test', turns: [reply] })
    expect(markdown).toContain(wiki.url)
    expect(markdown).not.toContain(quiz.why)
  })
  it('skips AI for empty results or manual search and can summarize saved sources without another search', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ ...found, results: [] }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json(found))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ research }))
    vi.stubGlobal('fetch', fetchMock)
    expect((await run()).text).toContain('No matching sources')
    const saved = (await run({ ...settings, autoBrief: false })).discovery
    expect((await run({ ...settings, autoQuiz: false, saved })).research).toEqual(research)
    expect(fetchMock.mock.calls.map(([path]) => path.split('/').pop())).toEqual([
      'session',
      'discover',
      'session',
      'discover',
      'session',
      'coach',
    ])
  })
  it('keeps links on an invalid citation and stops subsequent requests on cancellation', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json(found))
      .mockResolvedValueOnce(
        Response.json({
          research: { ...research, studies: [{ ...research.studies[0], source: 2 }] },
        })
      )
    vi.stubGlobal('fetch', mock)
    const turn = await run()
    expect(turn.discovery).toEqual(found)
    expect(turn.briefError).toMatch(/references/)
    expect(turn.research).toBeUndefined()
    const ac = new AbortController()
    mock.mockResolvedValueOnce(Response.json({})).mockImplementationOnce(() => {
      ac.abort()
      return Response.json(found)
    })
    await expect(run(settings, ac.signal)).rejects.toMatchObject({ name: 'AbortError' })
    expect(mock).toHaveBeenCalledTimes(5)
  })
  it('isolates session text and exports a self-contained book with no active content', () => {
    const book = studyBook()
    expect(book).not.toContain('Secret history')
    const html = studyBook({
      id: 'private-id',
      turns: [{ ...previous, text: '</pre><img src=x onerror=alert(1)>' }],
    })
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    expect(parsed.querySelectorAll('script,img,iframe,link,form,object,embed').length).toBe(0)
    expect(parsed.querySelector('pre')?.textContent).toContain('Secret history')
    expect(parsed.querySelector('pre')?.textContent).toContain('<img')
    expect(parsed.querySelectorAll('.exercise')).toHaveLength(topics.length * 3)
    expect(html).not.toContain('private-id')
  })
})

it('uses only allowed keywords and retries an empty planned search once with the original topic', async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(
      Response.json({ plan: { keywords: ['habits', 'unknown'], tools: ['wiki', 'web'] } })
    )
    .mockResolvedValueOnce(Response.json({ ...found, results: [] }))
    .mockResolvedValueOnce(Response.json(found))
  vi.stubGlobal('fetch', mock)
  const reply = await run({ ...settings, autoBrief: false, plan: true })
  const bodies = mock.mock.calls.map(([, init]) => JSON.parse(init.body))
  expect(bodies[1]).toEqual(
    expect.objectContaining({ history: [], message: 'Study habits', source: 'wiki', mode: 'Plan' })
  )
  expect(bodies.slice(2)).toEqual([
    { topic: 'habits', tools: ['wiki'] },
    { topic: 'Study habits', tools: ['wiki'] },
  ])
  expect(reply.discovery).toEqual(found)
})
