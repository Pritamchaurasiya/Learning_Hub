// Never import the key into a client component. The signed attempt fixes the level and shuffle.
type Question = [prompt: string, choices: [string, string, string], hint: string, solution: string]
export const bank: Record<string, [Question, Question, Question]> = {
  'lesson-neet-ug': [
    [
      'An object moves at 3 m/s for 5 s. Its displacement is…',
      ['15 m', '8 m', '1.67 m'],
      'Find the area of the rectangle.',
      '3 m/s × 5 s gives 15 m.',
    ],
    [
      'Travel at 5 m/s for 4 s, then −3 m/s for 2 s. Find the displacement.',
      ['14 m', '26 m', '8 m'],
      'Keep the sign of the return trip.',
      'The signed areas give 20 − 6 = 14 m. The distance is 26 m.',
    ],
    [
      'Velocity rises linearly from −2 to 6 m/s over 4 s. Find the displacement.',
      ['8 m', '16 m', '24 m'],
      'For constant acceleration, average the endpoint velocities.',
      'Average velocity is (−2 + 6)/2 = 2 m/s. Multiply by 4 s to get 8 m.',
    ],
  ],
  'lesson-cbse-class-12': [
    [
      'f(x) = x + 1 and g(x) = 3x. Find f(g(2)).',
      ['7', '9', '6'],
      'Start with g(2).',
      'g(2) = 6. Adding one gives 7.',
    ],
    [
      'f(x) = 2x and g(x) = x² − 1. Find g(f(3)).',
      ['35', '16', '17'],
      'Double before squaring.',
      'f(3) = 6. Squaring and subtracting one gives 35.',
    ],
    [
      'f(x) = √x and g(x) = x − 4. What is the real domain of f(g(x))?',
      ['x ≥ 4', 'x ≥ 0', 'x ≤ 4'],
      'Square roots require a nonnegative input.',
      'Solve x − 4 ≥ 0 to obtain x ≥ 4.',
    ],
  ],
  'lesson-gate-cse': [
    [
      'How many times can 16 be halved before reaching 1?',
      ['4', '8', '3'],
      'List the successive sizes.',
      '16 → 8 → 4 → 2 → 1 takes four splits.',
    ],
    [
      'T(n) = 2T(n/2) + n. What is the total nonrecursive work at depth two for n = 32?',
      ['32', '8', '64'],
      'There are four equal subproblems.',
      'Each subproblem costs 8. Four times 8 gives 32.',
    ],
    [
      'T(n) = 4T(n/2) + n with constant base cost. Find its growth.',
      ['Θ(n²)', 'Θ(n log n)', 'Θ(n)'],
      'How many leaves are there after log₂ n splits?',
      'Level cost doubles, so the last level dominates. There are 4^(log₂ n) = n² leaves.',
    ],
  ],
  'lesson-jee-advanced': [
    [
      'Two in-phase waves have amplitudes 3 and 2. What is their combined amplitude?',
      ['5', '1', '25'],
      'In phase means constructive.',
      'Add amplitudes directly to get 5.',
    ],
    [
      'Amplitudes are 3 and 1. Find the ratio of maximum to minimum intensity.',
      ['4', '2', '16'],
      'Divide the squared sum by the squared difference.',
      '4² / 2² = 4.',
    ],
    [
      'Maximum intensity is 25 times minimum intensity. Find the larger to smaller amplitude ratio.',
      ['3/2', '5', '5/2'],
      'Take a square root and solve (r + 1)/(r − 1) = 5.',
      'r + 1 = 5r − 5, so r = 6/4 = 3/2.',
    ],
  ],
  'lesson-jee-main': [
    [
      'A wheel rolls at 6 rad/s with radius 0.5 m. Find its speed.',
      ['3 m/s', '12 m/s', '6 m/s'],
      'Use v = ωR.',
      '6 × 0.5 = 3 m/s.',
    ],
    [
      'A solid disc of mass 4 kg rolls at 2 m/s. Find its kinetic energy.',
      ['12 J', '8 J', '16 J'],
      'Include translation and rotation.',
      '¾ × 4 × 2² = 12 J.',
    ],
    [
      'A solid disc rolls from rest through a vertical drop h without losses. Find v².',
      ['4gh/3', '2gh', 'gh'],
      'Set potential energy lost equal to both kinetic energy terms.',
      'mgh = ¾mv². Cancel m and isolate v².',
    ],
  ],
  'lesson-dsa-software-engineering': [
    [
      'Which layer of a skip list contains every key?',
      ['Base', 'Highest', 'Second'],
      'Shortcuts omit some keys.',
      'The base is the complete sorted list.',
    ],
    [
      'At 30 your next shortcut is 50. You seek 42. What next?',
      ['Descend at 30', 'Advance to 50', 'Stop searching'],
      'Do not overshoot.',
      'A lower level can contain keys strictly between 30 and 50.',
    ],
    [
      'Each key is independently promoted with probability ½ at each step. Of 64 base keys, how many are expected two levels above?',
      ['16', '32', '8'],
      'A key must be promoted twice.',
      'Each key reaches that layer with probability ¼. Expect 64/4 = 16.',
    ],
  ],
}
