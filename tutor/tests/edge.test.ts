import test from 'node:test'
import assert from 'node:assert/strict'
import { consume, guard } from '../edge/guard'
test('burst limit refills proportionally and rejects missing identity', async () => {
  let state = consume(undefined, 1000, 2, 1)
  state = consume(state.bucket, 1000, 2, 1)
  assert.ok(state.allowed)
  state = consume(state.bucket, 1500, 2, 1)
  assert.ok(!state.allowed)
  assert.ok(consume(state.bucket, 2000, 2, 1).allowed)
  const req = new Request('https://learninghub-385.pages.dev/api/studio/plan')
  assert.equal((await guard(req, 'https://localhost'))?.status, 401)
})
