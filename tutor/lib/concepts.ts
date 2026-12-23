// Sparse topic vectors for the bundled curriculum. Unknown terms rely on PostgreSQL text search.
const families = [
  [
    'velocity',
    'kinematics',
    'speed',
    'acceleration',
    'displacement',
    'distance',
    'slope',
    'cyclist',
    'travel',
    'journey',
  ],
  [
    'functions',
    'compose',
    'function',
    'composition',
    'mapping',
    'domain',
    'commute',
    'outer',
    'inner',
    'algebra',
  ],
  [
    'recurrences',
    'recurrence',
    'recursion',
    'recursive',
    'merge',
    'splits',
    'divide',
    'conquer',
    'halving',
    'tree',
  ],
  [
    'waves',
    'wave',
    'interference',
    'light',
    'amplitude',
    'intensity',
    'optics',
    'phase',
    'coherent',
    'brightness',
  ],
  [
    'roll',
    'disc',
    'rolling',
    'rotation',
    'rotational',
    'angular',
    'inertia',
    'wheel',
    'torque',
    'slipping',
    'kinetic',
  ],
  [
    'skip',
    'lookup',
    'shortcuts',
    'layers',
    'promotion',
    'probabilistic',
    'randomized',
    'linked',
    'lists',
    'search',
  ],
  ['physics', 'motion', 'mechanics', 'energy'],
  ['algorithms', 'algorithm', 'complexity', 'dsa', 'programming', 'computer'],
]
export function concepts(text: string) {
  const tokens = new Set(text.toLowerCase().match(/[a-z]+/g))
  const vector = Array<number>(384).fill(0)
  families.forEach((terms, i) => {
    const matches = terms.filter((s) => tokens.has(s)).length
    if (matches) vector[i] = Math.sqrt(matches)
  })
  return vector.some((n) => n !== 0) ? vector : null
}
