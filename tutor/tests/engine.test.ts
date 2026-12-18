import test from 'node:test'
import assert from 'node:assert/strict'
import { lessons } from '../lib/catalog'
import { schedule, initial } from '../lib/scheduler'
import { bank } from '../server/questions'
test('SM-2 learns, lapses and limits slow or fast answers', () => {
  const fast = schedule(initial, true, 9000)
  const slow = schedule(initial, true, 58000)
  assert.equal(fast.interval_days, 1)
  assert.ok(fast.ease > slow.ease && fast.difficulty > slow.difficulty)
  const second = schedule(fast, true, 19000)
  assert.equal(second.interval_days, 6)
  assert.ok(schedule(second, true, 9000).interval_days > 6)
  const reset = schedule(second, false, 56000)
  assert.equal(reset.repetitions, 0)
  assert.equal(reset.delay, 600000)
  assert.equal(schedule(reset, true, 21000).interval_days, 1)
})
test('all lesson levels have distinct choices, hints and solutions', () => {
  for (const l of lessons) {
    assert.equal(bank[l.id].length, 3)
    for (const [q, choices, hint, solution] of bank[l.id]) {
      assert.ok(q && solution && hint)
      assert.equal(new Set(choices).size, 3)
    }
  }
})
