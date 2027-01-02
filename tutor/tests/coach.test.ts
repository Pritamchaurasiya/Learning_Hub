import test from 'node:test'
import assert from 'node:assert/strict'
import {
  coachRoute,
  decodeAnswer,
  type Inference,
  outputOptions,
  papers,
  prompt,
  question,
} from '../edge/coach'
import { parseResearch, sourceCount } from '../lib/research'

test('research comparisons require exactly the supplied source IDs', () => {
  const result = {
    studies: [
      { source: 2, finding: 'Reported improvement.', limitation: 'Small sample.' },
      { source: 1, finding: 'Reported no change.', limitation: 'Short follow-up.' },
    ],
    synthesis: 'The outcomes differ.',
    uncertainty: 'The abstracts omit details.',
  }
  assert.equal(sourceCount('[1] First\nExcerpt\n\n[2] Second\nExcerpt'), 2)
  assert.equal(sourceCount('[1] First\n[3] Third'), 0)
  assert.equal(sourceCount('[1] A\n[1] B'), 0)
  assert.equal(parseResearch(result, 2).studies[0].source, 1)
  const wrap = (value: unknown) => ({ choices: [{ message: { content: JSON.stringify(value) } }] })
  assert.deepEqual(decodeAnswer(wrap(result), 'Research', 2), { research: parseResearch(result, 2) })
  for (const studies of [
    [result.studies[0]],
    [result.studies[0], result.studies[0]],
    [result.studies[0], { ...result.studies[1], source: 3 }],
    [result.studies[0], { ...result.studies[1], limitation: '' }],
    [result.studies[0], { ...result.studies[1], finding: 'Result [9]' }],
    [result.studies[0], { ...result.studies[1], finding: 'https://example.com' }],
  ]) assert.throws(() => decodeAnswer(wrap({ ...result, studies }), 'Research', 2))
  assert.throws(() => decodeAnswer(wrap(result), 'Research'))
  assert.deepEqual(outputOptions('Research').response_format?.json_schema.required, [
    'studies', 'synthesis', 'uncertainty',
  ])
})

test('research route validates source coverage before returning an AI comparison', async () => {
  const host = 'https://learninghub-385.pages.dev'
  const request = () => new Request(host + '/api/studio/coach', {
    method: 'POST',
    headers: { origin: host, 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'Research', language: 'English', level: 'Exam prep', message: 'Compare abstracts',
      history: [], source: '[1] Study A\nA reported result.\n\n[2] Study B\nA second result.',
    }),
  })
  const original = globalThis.fetch
  globalThis.fetch = async () => Response.json({ allowed: true })
  try {
    const result = {
      studies: [
        { source: 1, finding: 'First result.', limitation: 'Methods unclear.' },
        { source: 2, finding: 'Second result.', limitation: 'Sample unclear.' },
      ],
      synthesis: 'Different results.', uncertainty: 'Full methods are needed.',
    }
    const inference = (value: unknown) => ({
      run: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }),
    })
    const good = await coachRoute(request(), host, inference(result))
    assert.equal(good.status, 200)
    assert.deepEqual(await good.json(), { research: result })
    const bad = await coachRoute(request(), host, inference({ ...result, studies: [result.studies[0]] }))
    assert.equal(bad.status, 503)
  } finally {
    globalThis.fetch = original
  }
})

const input = question.parse({
  mode: 'Guide',
  language: 'Hinglish',
  level: 'Exam prep',
  message: 'How can I differentiate x squared?',
  history: [],
  source: '',
})

test('retains the question and removes whole history pairs when the UTF-8 budget is tight', () => {
  const { messages, bytes } = prompt({
    ...input,
    history: Array(2).fill({ q: 'x'.repeat(500), a: 'y'.repeat(700) }),
    source: 'क'.repeat(1150),
  })
  assert.equal(messages.length, 2)
  assert.match(messages[0].content, /Do not reveal the final solution/)
  assert.match(messages[0].content, /Roman script/)
  assert.ok(messages[1].content.endsWith(input.message))
  assert.ok(bytes <= 5400)
  assert.equal(bytes, Buffer.byteLength(JSON.stringify(messages)))
  assert.throws(() => question.parse({ ...input, model: 'other' }))
  assert.throws(() => question.parse({ ...input, quickModel: 'other' }))
})

test('rejects incomplete answers, hidden reasoning, duplicates and invalid answer keys', () => {
  const wrap = (content: string, finish_reason = 'stop') => ({
    choices: [{ message: { content }, finish_reason }],
  })
  const quiz = {
    prompt: 'What is 2 + 3?',
    choices: ['2', '3', '4', '5'],
    correct: 3,
    hint: 'Count up.',
    why: 'Start at two and count three more.',
  }
  assert.deepEqual(decodeAnswer(wrap('```json\n' + JSON.stringify(quiz) + '\n```'), 'Quiz'), {
    quiz,
  })
  for (const invalid of [{ correct: 4 }, { choices: ['1', '2', ' 2', '4'] }]) {
    assert.throws(() => decodeAnswer(wrap(JSON.stringify({ ...quiz, ...invalid })), 'Quiz'))
  }
  const step = {
    feedback: 'Adding gives 2x + 10 = 18.',
    hint: 'Undo the constant.',
    question: 'What cancels +5?',
  }
  assert.deepEqual(decodeAnswer(wrap(JSON.stringify(step)), 'Guide'), {
    text: 'Adding gives 2x + 10 = 18.\n\nUndo the constant.\n\nWhat cancels +5?',
  })
  assert.throws(() => decodeAnswer(wrap(JSON.stringify({ ...step, question: '' })), 'Guide'))
  assert.equal(
    outputOptions('Quiz').response_format?.json_schema.properties.choices !== undefined,
    true,
  )
  assert.deepEqual(
    outputOptions('Guide').response_format?.json_schema.required,
    Object.keys(step),
  )
  assert.deepEqual(outputOptions('Explain'), {})
  assert.throws(() => decodeAnswer(wrap('Unfinished', 'length'), 'Explain'))
  assert.throws(() => decodeAnswer(wrap('<think>x</think>'), 'Guide'))
})

test('only distinct article excerpts with valid DOI metadata are returned', () => {
  const article = {
    title: ['<i>Learning</i> &amp; memory'],
    abstract: '<p>Abstract ' + 'Recall practice. '.repeat(80) + '</p>',
    DOI: '10.1234/practice',
  }
  const items = [article, article, { ...article, DOI: 'https://example.com' }, { title: [] }]
  const result = papers({ message: { items } })
  assert.equal(result.length, 1)
  assert.equal(result[0].title, 'Learning & memory')
  assert.ok(result[0].excerpt.startsWith('Recall'))
  assert.ok(result[0].excerpt.length <= 620)
})

test('privacy and origin checks happen before any external request', async () => {
  const host = 'https://learninghub-385.pages.dev'
  const send = (data: object, origin = host) =>
    coachRoute(
      new Request(host + '/api/studio/coach', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ ...input, ...data }),
      }),
      host,
    )
  assert.equal((await send({}, 'https://example.com')).status, 403)
  assert.equal((await send({ mode: 'Research' })).status, 400)
  assert.equal((await send({ source: 'me@example.org' })).status, 400)
  assert.equal((await send({ message: 'x'.repeat(20000) })).status, 400)
  assert.equal((await send({})).status, 503)
})

test('summary mode uses the quoted chapter and rejects an unstructured or incomplete reply', () => {
  const source = 'A Raft leader replicates log entries.'
  const { messages, bytes } = prompt({ ...input, mode: 'Summary', source })
  assert.match(messages[0].content, /Hinglish|Roman script/)
  assert.ok(messages[1].content.includes(source))
  assert.ok(bytes < 5400)
  const summary = { summary: 'Raft uses a leader.', keyTakeaways: ['A leader replicates entries.'] }
  const decode = (obj: unknown) => decodeAnswer({ choices: [
    { message: { content: JSON.stringify(obj) }, finish_reason: 'stop' },
  ] }, 'Summary')
  assert.deepEqual(decode(summary), summary)
  assert.throws(() => decode({ ...summary, keyTakeaways: [] }))
  assert.throws(() => decode({ ...summary, summary: ' ' }))
  assert.deepEqual(outputOptions('Summary').response_format?.json_schema.required, Object.keys(summary))
})

test('routes Qwen only for quick Explain and preserves the guarded Gemma and GPT-OSS paths', async () => {
  const host = 'https://learninghub-385.pages.dev'
  const original = globalThis.fetch
  const reservations: Array<{ units: number; depth?: string }> = []
  const calls: Array<{ model: string; options: Record<string, unknown> }> = []
  globalThis.fetch = async (_url, init) => {
    reservations.push(JSON.parse(String(init?.body ?? '{}')) as { units: number; depth?: string })
    return Response.json({ allowed: true })
  }
  const quiz = {
    prompt: 'What is 2 + 3?',
    choices: ['2', '3', '4', '5'],
    correct: 3,
    hint: 'Count up.',
    why: 'Start at two and count three more.',
  }
  const inference: Inference = {
    run: async (model, options) => {
      calls.push({ model, options })
      if (model === '@cf/openai/gpt-oss-120b') {
        return {
          status: 'completed',
          output: [
            {
              type: 'message',
              role: 'assistant',
              status: 'completed',
              content: [{ type: 'output_text', text: 'A deeper explanation.' }],
            },
          ],
        }
      }
      const content =
        model === '@cf/qwen/qwen3.8-27b' ? 'A Qwen explanation.' : JSON.stringify(quiz)
      return { choices: [{ message: { content }, finish_reason: 'stop' }] }
    },
  }
  const send = (data: Record<string, unknown>) =>
    coachRoute(
      new Request(host + '/api/studio/coach', {
        method: 'POST',
        headers: { origin: host, 'content-type': 'application/json' },
        body: JSON.stringify({ ...input, ...data }),
      }),
      host,
      inference
    )
  try {
    const qwen = await send({
      mode: 'Explain',
      message: 'Explain a simple algebra idea.',
      depth: 'quick',
      quickModel: 'qwen',
    })
    assert.equal(qwen.status, 200)
    assert.deepEqual(await qwen.json(), { text: 'A Qwen explanation.' })
    assert.equal(calls[0].model, '@cf/qwen/qwen3.8-27b')
    assert.equal(reservations[0].units, 80)

    const structured = await send({
      mode: 'Quiz',
      message: 'Create a short algebra practice question.',
      depth: 'quick',
      quickModel: 'qwen',
    })
    assert.equal(structured.status, 200)
    assert.deepEqual(await structured.json(), { quiz })
    assert.equal(calls[1].model, '@cf/google/gemma-4-26b-a4b-it')
    assert.ok(calls[1].options.response_format)

    const deep = await send({
      mode: 'Explain',
      message: 'Explain the idea in greater depth.',
      depth: 'deep',
      quickModel: 'qwen',
    })
    assert.equal(deep.status, 200)
    assert.deepEqual(await deep.json(), { text: 'A deeper explanation.' })
    assert.equal(calls[2].model, '@cf/openai/gpt-oss-120b')
    assert.equal(reservations[2].depth, 'deep')
  } finally {
    globalThis.fetch = original
  }
})

