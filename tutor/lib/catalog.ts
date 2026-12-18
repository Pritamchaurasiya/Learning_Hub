export type Lesson = {
  id: string
  subject: string
  title: string
  concept: string
  formula: string
  example: string
  steps: string[]
  takeaway: string
  tags: string
}
export const lessons: Lesson[] = [
  {
    id: 'lesson-neet-ug',
    subject: 'Physics',
    title: 'Read a velocity graph',
    concept:
      'A velocity graph tells you how fast an object moves and in which direction. Its slope gives acceleration. The signed area under the line gives displacement.',
    formula: 'Δx = v₁t₁ + v₂t₂',
    example:
      'A cyclist rides east at 4 m/s for 3 seconds, then west at 2 m/s for 2 seconds. Where do they finish?',
    steps: [
      'Take east as positive. The first leg contributes 4 × 3 = 12 metres.',
      'The return trip contributes −2 × 2 = −4 metres.',
      'Add the signed areas. The cyclist ends 8 metres east of the start.',
    ],
    takeaway:
      'Distance counts both legs, so the cyclist rode 16 metres in total. Displacement keeps the direction.',
    tags: 'motion speed area displacement acceleration kinematics neet',
  },
  {
    id: 'lesson-cbse-class-12',
    subject: 'Mathematics',
    title: 'Compose two functions',
    concept:
      'Composition sends the output of one function into the next. Read the brackets from the inside out.',
    formula: '(f ∘ g)(x) = f(g(x))',
    example: 'Let f(x) = x + 2 and g(x) = x². Does swapping the order change the result for x = 3?',
    steps: [
      'Square first. g(3) = 9, then f(9) = 11.',
      'Reverse the order. f(3) = 5, then g(5) = 25.',
      '11 and 25 are different, so the functions do not commute.',
    ],
    takeaway: 'The inner output must lie in the domain of the outer function.',
    tags: 'algebra mapping order relations domain cbse',
  },
  {
    id: 'lesson-gate-cse',
    subject: 'Computer science',
    title: 'Solve a recurrence',
    concept:
      'A recursion tree shows how a problem splits. Multiply the number of calls at a level by the work done in each call.',
    formula: 'T(n) = 2T(n/2) + n',
    example:
      'How much work does merge sort do for eight elements if each merge costs its input size?',
    steps: [
      'The first merge level costs 8 units. The next has two merges of 4 units each.',
      'The last has four merges of 2. Each level costs 8.',
      'Three levels cost 24 units. In general there are log₂ n levels, giving Θ(n log n).',
    ],
    takeaway: 'Count the leaves separately when the base case has a cost.',
    tags: 'algorithms recursion merge sort complexity divide and conquer gate dsa',
  },
  {
    id: 'lesson-jee-advanced',
    subject: 'Physics',
    title: 'Interference and intensity',
    concept:
      'Coherent waves keep a stable phase difference. Add their amplitudes before converting to intensity.',
    formula: 'Imax / Imin = (A + B)² / (A − B)²',
    example: 'Two waves have amplitudes 2 and 1. How bright is a maximum compared with a minimum?',
    steps: [
      'At a maximum the amplitudes add to 3.',
      'At a minimum the amplitudes oppose each other, leaving 1.',
      'Square the ratio. The maximum intensity is 9 times the minimum.',
    ],
    takeaway: 'Equal amplitudes give a zero minimum. The ratio then has no finite value.',
    tags: 'waves optics light superposition phase jee advanced',
  },
  {
    id: 'lesson-jee-main',
    subject: 'Physics',
    title: 'Rolling without slipping',
    concept:
      'A rolling disc moves forward and spins about its centre. The two speeds are linked because the point touching the ground is instantaneously at rest.',
    formula: 'v = ωR  ·  K = ¾mv²',
    example: 'A solid disc of mass 2 kg rolls at 4 m/s. How much kinetic energy does it have?',
    steps: [
      'Translation contributes ½ × 2 × 4² = 16 joules.',
      'For a solid disc I = mR²/2. Rotation contributes ½Iω² = ¼mv² = 8 joules.',
      'The total is 24 joules.',
    ],
    takeaway:
      'The factor ¾ applies to a uniform solid disc. A hoop has a different moment of inertia.',
    tags: 'mechanics rotation kinetic energy angular speed inertia jee main',
  },
  {
    id: 'lesson-dsa-software-engineering',
    subject: 'Computer science',
    title: 'Search a skip list',
    concept:
      'A skip list keeps a sorted base layer and sparse shortcut layers. Advance while the next key is small enough, then descend.',
    formula: 'Expected O(log n)  ·  Worst O(n)',
    example:
      'You are looking for 47. The upper layer contains 10, 40 and 60. The base layer also contains 43 and 47.',
    steps: [
      'Move from 10 to 40 on the upper layer.',
      '60 would overshoot the target, so descend at 40.',
      'Pass 43 to reach 47 on the base layer.',
    ],
    takeaway:
      'Random promotion gives short paths on average. Without useful shortcuts the search can visit every key.',
    tags: 'dsa data structures linked list algorithms randomized lookup complexity',
  },
]
export const lessonById = new Map(lessons.map((l) => [l.id, l]))
export const notes = (l: Lesson) =>
  [l.subject, l.concept, l.example, ...l.steps, l.takeaway, l.tags].join(' ')
