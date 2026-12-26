import { z } from 'zod'
import { chapterExcerpts } from '../services/ebookTutor'
import type { Equation } from './algebra'
import { lessons, type Lesson } from '../../../tutor/lib/catalog'
import {
  approvePlan,
  discovery,
  evidence,
  providers,
  type Discovery,
  type Plugin,
} from '../../../tutor/lib/discovery'
import { parseResearch } from '../../../tutor/lib/research'
import { variants, type Exercise, type PracticeLevel } from './practiceVariants'

export const modes = ['Explain', 'Guide', 'Quiz', 'Research'] as const
export type Mode = (typeof modes)[number]
export const languages = ['English', 'Hinglish', 'हिन्दी'] as const
export const levels = ['Foundation', 'Exam prep', 'Advanced'] as const
export type Language = (typeof languages)[number]
export type Level = (typeof levels)[number]
const quizSchema = z.object({
  prompt: z.string().min(1),
  choices: z.array(z.string()).length(4),
  correct: z.number().int().min(0).max(3),
  hint: z.string(),
  why: z.string(),
})
export type Quiz = z.infer<typeof quizSchema>
const paperSchema = z.object({
  title: z.string(),
  doi: z.string().regex(/^10\.\d{4,9}\/[^\s?#]+$/i),
  excerpt: z.string(),
  journal: z.string(),
  year: z.number().nullable(),
  author: z.string(),
})
export type Paper = z.infer<typeof paperSchema>
export type TutorOptions = {
  deep: boolean
  quickModel?: 'gemma' | 'qwen'
  plan?: boolean
  tools: Plugin[]
  autoBrief: boolean
  autoQuiz: boolean
  progress?: (stage: string) => void
  publish?: (turn: Turn) => void
  saved?: Discovery
}
export const coachLabel = 'LearningHub Tutor'
export type Turn = {
  discovery?: Discovery
  briefError?: string
  searchNote?: string
  q: string
  mode: Mode
  text: string
  source: string
  quiz?: Quiz
  papers?: Paper[]
  lesson?: Lesson
  equation?: Equation
  choice?: number
  attempts?: number[]
  hint?: boolean
  revealed?: number
  excerpt?: string
  research?: ReturnType<typeof parseResearch>
  citations?: Paper[]
  quizTopic?: string
  quizLevel?: PracticeLevel
}
export type Thread = { id: string; turns: Turn[] }
export const topics = [
  ...lessons,
  {
    id: 'derivatives',
    subject: 'Mathematics',
    title: 'Derivatives and the chain rule',
    tags: 'calculus differentiate derivative slope tangent chain rule',
    concept:
      'For a function inside another function, multiply the outer rate of change by the inner rate of change.',
    formula: 'd/dx f(g(x)) = f′(g(x)) · g′(x)',
    example: 'Differentiate (3x + 1)².',
    steps: [
      'Call the inside u = 3x + 1.',
      'The rate of change of u² with respect to u is 2u. The rate of change of u with respect to x is 3.',
      'Multiply to get 6(3x + 1).',
    ],
    takeaway: 'Expanding first gives 9x² + 6x + 1. Its derivative 18x + 6 is the same.',
  },
  {
    id: 'pipeline',
    subject: 'Computer science',
    title: 'How instruction pipelines work',
    tags: 'cpu processor architecture pipeline clock cycles',
    concept:
      'A pipeline overlaps different stages of consecutive instructions. Each stage handles one instruction at a time.',
    formula: 'Ideal cycles = stages + instructions − 1',
    example: 'A 5-stage pipeline runs 8 instructions without stalls. How many cycles pass?',
    steps: [
      'The first instruction finishes in 5 cycles.',
      'The pipeline now completes one instruction per cycle.',
      'Seven more instructions take 7 more cycles, giving 12 cycles.',
    ],
    takeaway: 'Dependencies and branch mispredictions can introduce stalls.',
  },
  {
    id: 'density',
    subject: 'Science',
    title: 'Bulk density and pore space',
    tags: 'agriculture soil porosity mass bulk density volume',
    concept: 'Dry bulk density divides dry soil mass by the total sample volume, including pores.',
    formula: 'Porosity = 1 − bulk density / particle density',
    example: 'A 100 cm³ sample of soil weighs 130 g dry. Its particle density is 2.6 g/cm³.',
    steps: [
      'Bulk density is 130 / 100 = 1.3 g/cm³.',
      'Solids occupy a fraction 1.3 / 2.6 = 0.5.',
      'One minus 0.5 gives a pore fraction of 0.5, or 50%.',
    ],
    takeaway: 'Use the same units for both densities.',
  },
]
const exercises: Exercise[] = [
  [
    'A runner moves at +3 m/s for 4 seconds and −2 m/s for 3 seconds. What is the displacement?',
    ['18 m', '6 m', '12 m', '−6 m'],
    1,
    'Use the negative sign on the second leg.',
    '3 × 4 − 2 × 3 = 6 m. The total distance is 18 m.',
  ],
  [
    'If f(x) = 3x and g(x) = x + 4, find f(g(2)).',
    ['10', '6', '18', '14'],
    2,
    'Start inside the brackets.',
    'g(2) = 6. Applying f to 6 gives 18.',
  ],
  [
    'How many times can 16 be halved before reaching 1?',
    ['4', '16', '3', '8'],
    0,
    'Count the edges between adjacent sizes.',
    '16 → 8 → 4 → 2 → 1. There are 4 splits.',
  ],
  [
    'Waves have amplitudes 3 and 1. What is the maximum to minimum intensity ratio?',
    ['2', '8', '16', '4'],
    3,
    'Add and subtract before squaring.',
    '(3 + 1)² / (3 − 1)² = 16 / 4 = 4.',
  ],
  [
    'A uniform solid disc of mass 4 kg rolls at 2 m/s without slipping. Find its total kinetic energy.',
    ['8 J', '12 J', '16 J', '4 J'],
    1,
    'Include both translational and rotational energy.',
    '¾ × 4 × 2² = 12 J. Translation alone contributes 8 J.',
  ],
  [
    'What is the worst-case lookup time in a skip list with n keys?',
    ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
    2,
    'What happens if every shortcut is missing?',
    'In the worst case, the sorted base layer must be traversed linearly.',
  ],
  [
    'Differentiate (2x + 1)³.',
    ['6(2x + 1)²', '3(2x + 1)²', '6x²', '2(2x + 1)³'],
    0,
    'Include the rate of change of the inside expression.',
    'The outer derivative is 3(2x + 1)² and the inner derivative is 2. Multiply them.',
  ],
  [
    'A 4-stage pipeline handles 12 instructions without stalls. How many cycles are required?',
    ['16', '12', '48', '15'],
    3,
    'Count the first instruction separately.',
    '4 cycles fill the pipeline, then 11 more finish the rest.',
  ],
  [
    'Bulk density is 1 g/cm³ and particle density is 2.5 g/cm³. Find the porosity.',
    ['40%', '60%', '25%', '75%'],
    1,
    'Calculate the solid fraction first.',
    '1 − 1 / 2.5 = 0.6, or 60%.',
  ],
]
const words = (s: string) =>
  [...new Set(s.toLowerCase().match(/[\p{L}\p{N}\p{M}]{3,}/gu) ?? [])].filter(
    w =>
      ![
        'the',
        'and',
        'how',
        'are',
        'can',
        'what',
        'work',
        'this',
        'why',
        'for',
        'with',
        'explain',
        'find',
        'solve',
        'from',
        'please',
        'give',
        'have',
        'help',
        'example',
        'question',
        'practice',
        'quiz',
        'compute',
        'about',
        'teach',
        'which',
        'one',
        'two',
        'use',
        'show',
        'step',
      ].includes(w)
  )
export function matchLesson(q: string) {
  const terms = words(q)
  return topics
    .map(l => ({
      l,
      score: terms.reduce(
        (n, w) => n + (words(l.title).includes(w) ? 5 : words(l.tags).includes(w) ? 3 : 0),
        0
      ),
    }))
    .filter(i => i.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.l
}
export function excerpts(notes: string, q: string) {
  const keys = words(q)
  return notes
    .split(/\n+|(?<=[.?!।])\s+/)
    .flatMap(s => s.match(/.{1,450}/gu) ?? [])
    .map((s, i) => ({
      s: s.trim(),
      i,
      score: keys.filter(w => s.toLowerCase().includes(w)).length,
    }))
    .filter(x => x.s.length > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 4)
    .sort((a, b) => a.i - b.i)
    .map(x => x.s)
    .join('\n')
    .slice(0, 1450)
}
export function localTurn(
  q: string,
  mode: Mode,
  l: Lesson | undefined,
  notes: string,
  level: PracticeLevel = 2
): Turn {
  const base = { q, mode, source: 'Local lesson' }
  if (notes)
    return {
      ...base,
      source: 'Your notes',
      text: 'Closest passages from your notes. Read them, then explain the main idea without looking.',
      excerpt: excerpts(notes, q),
    }
  if (!l)
    return { ...base, text: 'Choose a lesson below, or switch to Live AI for an open question.' }
  if (mode === 'Quiz') {
    const index = topics.indexOf(l)
    const pair = variants[l.id]
    const exercise = level === 2 ? exercises[index] : pair?.[level === 1 ? 0 : 1]
    if (!exercise) return { ...base, text: 'This lesson has no local quiz yet.' }
    const [prompt, choices, correct, hint, why] = exercise
    const offset = level === 2 ? 0 : (index + level) % choices.length
    const rotated = [...choices.slice(offset), ...choices.slice(0, offset)]
    return {
      ...base,
      text: '',
      quizTopic: l.id,
      quizLevel: level,
      quiz: {
        prompt,
        choices: rotated,
        correct: (correct - offset + choices.length) % choices.length,
        hint,
        why,
      },
    }
  }
  return { ...base, text: l.concept, lesson: l, revealed: mode === 'Guide' ? 0 : l.steps.length }
}

export function nextLocalLevel(turn: Turn): PracticeLevel | undefined {
  if (!turn.quiz || turn.choice === undefined || !turn.quizLevel) return
  if (firstTryCorrect(turn))
    return turn.quizLevel < 3 ? ((turn.quizLevel + 1) as PracticeLevel) : undefined
  return turn.quizLevel > 1 ? ((turn.quizLevel - 1) as PracticeLevel) : undefined
}

export function firstTryCorrect(turn: Turn) {
  return !!turn.quiz && (turn.attempts?.[0] ?? turn.choice) === turn.quiz.correct
}

// Allow one retry after a hint. The first attempt remains available for adaptation.
export function answerQuiz(turn: Turn, choice: number): Partial<Turn> {
  if (
    !turn.quiz ||
    turn.choice !== undefined ||
    !Number.isInteger(choice) ||
    choice < 0 ||
    choice >= turn.quiz.choices.length ||
    turn.attempts?.includes(choice)
  )
    return {}
  const attempts = [...(turn.attempts ?? []), choice]
  if (choice === turn.quiz.correct || attempts.length >= 2) return { attempts, choice }
  return { attempts, hint: true }
}
export const dataSet = z.object({ papers: z.array(paperSchema).max(3) })
export const answer = z.union([
  z.object({ text: z.string().min(1).max(8000) }),
  z.object({ quiz: quizSchema }),
])
export const noteFile = z.string().trim().min(1).max(50000)
export const ask = z.string().trim().min(1).max(2000)
export function comparison(items: Paper[]) {
  return items
    .map((p, i) => `[${i + 1}] ${p.title.slice(0, 115)}\n${p.excerpt.slice(0, 520)}`)
    .join('\n\n')
}
export function nextQuizPrompt(turn: Turn) {
  const { quiz, choice } = turn
  if (!quiz || choice === undefined) return ''
  const initial = turn.attempts?.[0] ?? choice
  const direction = firstTryCorrect(turn)
    ? 'Try a harder application of the same skill with a different example.'
    : 'Give me a simpler question about the step I missed. Use a different example.'
  return `${direction}\nPrevious question — ${quiz.prompt}\nMy choice — ${quiz.choices[initial]}`
}
export function exported(thread: Thread) {
  return thread.turns
    .map(t =>
      [
        `## ${t.q}`,
        `*${t.source}*`,
        t.text,
        t.excerpt,
        t.lesson &&
          [
            t.lesson.formula,
            t.lesson.example,
            ...t.lesson.steps.slice(0, t.revealed),
            t.revealed === t.lesson.steps.length ? t.lesson.takeaway : '',
          ].join('\n\n'),
        t.quiz &&
          [
            t.quiz.prompt,
            ...t.quiz.choices.map(c => `- ${c}`),
            t.choice !== undefined
              ? `Your choice — ${t.quiz.choices[t.choice]}\nFirst try — ${firstTryCorrect(t) ? 'correct' : 'incorrect'}\n\n${t.quiz.why}`
              : '',
          ].join('\n'),
        t.searchNote,
        t.discovery?.results
          .map((r, i) => `[${i + 1}] ${providers[r.tool]} · ${r.title} — ${r.url}\n${r.excerpt}`)
          .join('\n\n'),
        t.papers?.map(p => `${p.title} — https://doi.org/${p.doi}`).join('\n'),
        t.research &&
          [
            ...t.research.studies.map(s => `[${s.source}] ${s.finding}\n${s.limitation}`),
            t.research.synthesis,
            t.research.uncertainty,
            ...(t.citations ?? []).map(
              (p, i) => `[${i + 1}] ${p.title} — https://doi.org/${p.doi}`
            ),
          ].join('\n\n'),
      ]
        .filter(Boolean)
        .join('\n\n')
    )
    .join('\n\n---\n\n')
}
async function get(path: string, signal: AbortSignal, body?: object) {
  const r = await fetch(`/api/studio/${path}`, {
    method: body ? 'POST' : 'GET',
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    signal,
  })
  if (!r.ok) {
    const failure = z
      .object({ error: z.string().max(145) })
      .safeParse(await r.json().catch(() => null))
    throw new Error(
      failure.success ? failure.data.error : 'Connection unavailable. Try local lessons.'
    )
  }
  return (await r.json()) as unknown
}
export async function respond(
  q: string,
  mode: Mode,
  history: Turn[],
  language: Language,
  level: Level,
  source: string,
  signal: AbortSignal,
  citations?: Paper[],
  options?: TutorOptions
): Promise<Turn> {
  // Hindi and emoji occupy more bytes than UTF-16 characters. Keep the
  // question intact and shrink only the note excerpt before using the network.
  if (mode !== 'Research') {
    const available = 3980 - new TextEncoder().encode(JSON.stringify(q)).length
    if (available < (source ? 240 : 0)) throw new Error('Please shorten your question.')
    if (source && new TextEncoder().encode(JSON.stringify(source)).length > available)
      source = chapterExcerpts(source, available)
  }
  await get('session', signal, {})
  const depth = options?.deep ? 'deep' : 'quick'
  if (mode === 'Research' && !source && options) {
    const initial = { topic: q, tools: options.tools }
    let search = initial
    let searchNote = ''
    if (options.plan && !options.saved) {
      options.progress?.('Choosing keywords and sources…')
      try {
        const response = z.object({ plan: z.unknown() }).parse(
          await get('coach', signal, {
            mode: 'Plan',
            language,
            level,
            message: q,
            history: [],
            source: options.tools.join(','),
          })
        )
        search = approvePlan(response.plan, q, options.tools)
        searchNote = `Searched “${search.topic}” with ${search.tools.map(t => providers[t]).join(', ')}.`
      } catch (error) {
        if (signal.aborted) throw error
        searchNote = 'Planning was unavailable. Used the original topic and selected tools.'
      }
    }
    signal.throwIfAborted()
    options.progress?.('Searching selected sources…')
    let found = options.saved ?? discovery.parse(await get('discover', signal, search))
    if (
      !found.results.length &&
      (search.topic !== q || search.tools.length !== options.tools.length)
    ) {
      signal.throwIfAborted()
      options.progress?.('No matches yet. Trying the full topic…')
      found = discovery.parse(await get('discover', signal, initial))
      searchNote = 'Expanded the search to the original topic and all selected tools.'
    }
    const base: Turn = { q, mode, source: 'Source search', discovery: found, text: '', searchNote }
    if (!found.results.length)
      return { ...base, text: 'No matching sources. Try a broader topic or change your tools.' }
    if (!options.autoBrief) return base
    signal.throwIfAborted()
    if (!options.saved) options.publish?.(base)
    options.progress?.('Comparing the top sources and checking references…')
    try {
      const result = z.object({ research: z.unknown() }).parse(
        await get('coach', signal, {
          mode,
          language,
          level,
          depth,
          message: q,
          history: [],
          source: evidence(found.results),
        })
      )
      const turn: Turn = {
        ...base,
        source: coachLabel,
        research: parseResearch(result.research, Math.min(3, found.results.length)),
      }
      if (!options.autoQuiz) return turn
      signal.throwIfAborted()
      options.publish?.(turn)
      options.progress?.('Preparing a practice question…')
      try {
        const { quiz } = z.object({ quiz: quizSchema }).parse(
          await get('coach', signal, {
            mode: 'Quiz',
            language,
            level,
            depth,
            message: q,
            history: [],
            source: evidence(found.results),
          })
        )
        return { ...turn, quiz }
      } catch (error) {
        if (signal.aborted) throw error
        return { ...turn, briefError: 'The optional quiz could not be generated.' }
      }
    } catch (error) {
      if (signal.aborted) throw error
      return {
        ...base,
        briefError:
          error instanceof Error && error.name === 'Error'
            ? error.message
            : 'Could not verify the source references.',
      }
    }
  }
  if (mode === 'Research' && !source) {
    const papers = dataSet.parse(await get(`papers?q=${encodeURIComponent(q)}`, signal)).papers
    return {
      q,
      mode,
      papers,
      source: 'Crossref',
      text: papers.length
        ? 'Read the excerpts, then check the full articles before citing them.'
        : 'No matching abstracts found. Try a broader topic.',
    }
  }
  if (mode === 'Research') {
    if (!citations?.length) throw new Error('Select papers before comparing them.')
    const result = z.object({ research: z.unknown() }).parse(
      await get('coach', signal, {
        mode,
        language,
        level,
        depth,
        message: q,
        source,
        history: [],
      })
    )
    return {
      q,
      mode,
      source: coachLabel,
      text: '',
      excerpt: source,
      research: parseResearch(result.research, citations.length),
      citations,
    }
  }
  const previous = source
    ? []
    : history
        .filter(t => t.source === coachLabel && !t.excerpt && t.text && t.mode !== 'Research')
        .slice(-2)
        .map(t => ({ q: t.q.slice(0, 500), a: t.text.slice(0, 700) }))
  const r = answer.parse(
    await get('coach', signal, {
      mode,
      language,
      level,
      depth,
      message: q,
      source,
      history: previous,
      ...(mode === 'Explain' && depth === 'quick' && options?.quickModel
        ? { quickModel: options.quickModel }
        : {}),
    })
  )
  return {
    q,
    mode,
    source: coachLabel,
    text: 'text' in r ? r.text : '',
    quiz: 'quiz' in r ? r.quiz : undefined,
    excerpt: source || undefined,
  }
}
