// Local formative exercises. Answers are intentionally available on the device.
export type Exercise = [string, string[], number, string, string]
export type PracticeLevel = 1 | 2 | 3

export const variants: Record<string, [Exercise, Exercise]> = {
  'lesson-neet-ug': [
    [
      'A cart moves at +2 m/s for 3 s. Find displacement.',
      ['6 m', '5 m', '1.5 m', '−6 m'],
      0,
      'Multiply velocity by time.',
      '2 × 3 = 6 m.',
    ],
    [
      'Velocity rises linearly from −4 to +8 m/s over 6 s. Find displacement.',
      ['12 m', '24 m', '36 m', '−12 m'],
      0,
      'Use the average velocity.',
      '(−4 + 8)/2 × 6 = 12 m.',
    ],
  ],
  'lesson-cbse-class-12': [
    [
      'If f(x) = x + 2 and g(x) = 2x, find f(g(1)).',
      ['4', '6', '3', '2'],
      0,
      'Evaluate g first.',
      'g(1) = 2 and f(2) = 4.',
    ],
    [
      'If f(x) = √x and g(x) = 5 − x, find the real domain of f(g(x)).',
      ['x ≤ 5', 'x ≥ 5', 'x ≥ 0', 'All real x'],
      0,
      'Require the square root input to be nonnegative.',
      '5 − x ≥ 0 gives x ≤ 5.',
    ],
  ],
  'lesson-gate-cse': [
    [
      'How many halvings take 8 to 1?',
      ['3', '4', '2', '8'],
      0,
      'List the sizes.',
      '8 → 4 → 2 → 1 takes three halvings.',
    ],
    [
      'T(n) = 4T(n/2) + n with constant base cost. What is the growth?',
      ['Θ(n²)', 'Θ(n)', 'Θ(n log n)', 'Θ(log n)'],
      0,
      'Count the leaves.',
      'There are 4^(log₂ n) = n² leaves.',
    ],
  ],
  'lesson-jee-advanced': [
    [
      'Two in-phase waves have amplitudes 2 and 4. Find the combined amplitude.',
      ['6', '2', '8', '16'],
      0,
      'Add in-phase amplitudes.',
      '2 + 4 = 6.',
    ],
    [
      'Imax/Imin = 9 for two coherent waves. What is the larger to smaller amplitude ratio?',
      ['2', '3', '4', '9'],
      0,
      'Take the square root of the intensity ratio.',
      '(r + 1)/(r − 1) = 3 gives r = 2.',
    ],
  ],
  'lesson-jee-main': [
    [
      'A wheel rolls without slipping at 4 rad/s with radius 0.5 m. Find speed.',
      ['2 m/s', '8 m/s', '4 m/s', '0.5 m/s'],
      0,
      'Use v = ωR.',
      '4 × 0.5 = 2 m/s.',
    ],
    [
      'A solid disc rolls from rest through height h without losses. Find v².',
      ['4gh/3', '2gh', 'gh', '3gh/4'],
      0,
      'Equate mgh to total kinetic energy.',
      'mgh = ¾mv² gives v² = 4gh/3.',
    ],
  ],
  'lesson-dsa-software-engineering': [
    [
      'Which skip-list layer contains every key?',
      ['Base', 'Highest', 'Second', 'None'],
      0,
      'Think about the full sorted list.',
      'The base layer contains every key.',
    ],
    [
      'Each key is promoted independently with probability ½ per level. Of 32 keys, how many are expected two levels up?',
      ['8', '16', '4', '32'],
      0,
      'Multiply the two promotion probabilities.',
      '32 × ½ × ½ = 8.',
    ],
  ],
  derivatives: [
    [
      'Differentiate (x + 1)².',
      ['2(x + 1)', '2x', 'x + 1', '2(x + 1)²'],
      0,
      'Differentiate the outer square.',
      'The inner derivative is 1, giving 2(x + 1).',
    ],
    [
      'Differentiate (3x − 2)⁴.',
      ['12(3x − 2)³', '4(3x − 2)³', '12x³', '3(3x − 2)⁴'],
      0,
      'Multiply by the inner derivative.',
      '4(3x − 2)³ × 3 = 12(3x − 2)³.',
    ],
  ],
  pipeline: [
    [
      'A 3-stage ideal pipeline runs 2 instructions. How many cycles?',
      ['4', '6', '3', '5'],
      0,
      'Count the first instruction and one extra cycle.',
      '3 + 2 − 1 = 4 cycles.',
    ],
    [
      'A 6-stage ideal pipeline runs 20 instructions with 3 total stall cycles. How many cycles?',
      ['28', '25', '29', '120'],
      0,
      'Add stalls to the ideal count.',
      '6 + 20 − 1 + 3 = 28 cycles.',
    ],
  ],
  density: [
    [
      'Bulk density is 1 and particle density is 2 g/cm³. Find porosity.',
      ['50%', '25%', '75%', '100%'],
      0,
      'Subtract the solid fraction from one.',
      '1 − 1/2 = 0.5, or 50%.',
    ],
    [
      'Porosity is 40% and particle density is 2.5 g/cm³. Find bulk density.',
      ['1.5 g/cm³', '1 g/cm³', '2 g/cm³', '2.1 g/cm³'],
      0,
      'Rearrange the porosity formula.',
      '(1 − 0.4) × 2.5 = 1.5 g/cm³.',
    ],
  ],
}
