import { expect, it } from 'vitest'
import { checkAlgebra } from './algebra'

it('checks the actual operation, lets the student retry, and verifies the next two steps', () => {
  const first = checkAlgebra(
    'I solved 2x + 5 = 13 by adding 5 to both sides. Is that the best next step?',
    'Hinglish'
  )
  expect(first?.text).toContain('2x + 10 = 18')
  expect(first?.text).not.toContain('x = 4')
  const cancel = checkAlgebra('−5', 'Hinglish', first?.equation)
  expect(cancel?.text).toContain('2x = 8')
  const mistake = checkAlgebra('x = 8', 'English', cancel?.equation)
  expect(mistake?.text).toContain('changes the solution')
  expect(mistake?.equation).toEqual(cancel?.equation)
  expect(checkAlgebra('2', 'English', mistake?.equation)?.text).toContain('x = 4')
  expect(checkAlgebra('x = 4', 'English', mistake?.equation)?.equation).toBeUndefined()
})

it('compares equations by equivalence, including negatives and noninteger roots', () => {
  expect(checkAlgebra('-3x - 4 = 5 → -3x = 9', 'हिन्दी')?.text).toContain('एक ही')
  expect(checkAlgebra('4x+2=8 -> 2x=3', 'English')?.text).toContain('same solution')
  expect(checkAlgebra('2x+1=8 => x=4', 'English')?.text).toContain('changes')
  expect(checkAlgebra('x-5=2 by subtracting 5 from both sides', 'English')?.text).toContain(
    'x − 10 = -3'
  )
})

it('leaves unsupported expressions to other tools', () => {
  for (const q of [
    '2x² = 5',
    '2x = 1/2',
    'x = 5',
    '0x = 8',
    '2x + y = 7',
    '2x = 8 -> x = 4 -> x = 1',
    'y = 2x + 1',
    '1.2x = 5',
  ]) {
    expect(checkAlgebra(q, 'English')).toBeUndefined()
  }
})
