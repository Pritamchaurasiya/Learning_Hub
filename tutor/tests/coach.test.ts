import test from 'node:test'
import assert from 'node:assert/strict'
import {
  coachRoute,
  decodeAnswer,
  outputOptions,
  papers,
  prompt,
  question,
} from '../edge/coach'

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
