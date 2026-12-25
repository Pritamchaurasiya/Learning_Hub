import type { Language, Turn } from './study'

export type Equation = { a: number; b: number; c: number }

function display({ a, b, c }: Equation) {
  const factor = a === 1 ? '' : a === -1 ? '−' : String(a)
  const constant = b ? ` ${b < 0 ? '−' : '+'} ${Math.abs(b)}` : ''
  return `${factor}x${constant} = ${c}`
}

// Keep this grammar narrow. Never evaluate a learner's text as code.
function parse(input: string): Equation | undefined {
  if (/\d\s+\d/.test(input)) return
  const [left, right, extra] = input.replace(/\s+/g, '').toLowerCase().split('=')
  if (extra !== undefined || !right || !/^[+-]?\d{1,6}$/.test(right)) return
  const [factor, term, more] = left.split('x')
  if (term === undefined || more !== undefined || !/^[+-]?\d{0,6}$/.test(factor)) return
  if (term && !/^[+-]\d{1,6}$/.test(term)) return
  const a = Number(/^[+-]?$/.test(factor) ? `${factor}1` : factor)
  if (a) return { a, b: Number(term), c: Number(right) }
}

function change(input: string) {
  const op = /^(add(?:ed|ing)?|subtract(?:ed|ing)?)\s+([+-]?\d{1,6})$/i.exec(input)
  if (op) return (/^add/i.test(op[1]) ? 1 : -1) * Number(op[2])
  if (/^[+-]?\s*\d{1,6}$/.test(input)) return Number(input.replace(/\s/g, ''))
  return undefined
}

export function checkAlgebra(q: string, language: Language, previous?: Equation): Turn | undefined {
  const input = q.trim().replace(/−/g, '-')
  const say = (en: string, hi: string, mixed: string) =>
    language === 'English' ? en : language === 'हिन्दी' ? hi : mixed
  const parts = input.toLowerCase().replace(/\s+/g, ' ').split(' by ')
  const stated = parts.length === 2 ? parts[0].replace(/^i (solved|tried) /, '') : ''
  const operation = stated ? /^(.*) (to|from|on) both sides[.?]?(.*)$/.exec(parts[1]) : undefined
  if (
    operation &&
    operation[3] &&
    !/^ (is|was) (this|that|it) (right|correct|the best next step|the best step)\??$/.test(
      operation[3]
    )
  )
    return
  const pair = input.split(/\s*(?:->|→|⇒|=>|\r?\n)\s*/)
  if (pair.length > 2) return
  const start = operation ? parse(stated) : pair.length === 2 ? parse(pair[0]) : previous
  const attempt = operation ? operation[1] : pair[pair.length - 1]
  const next = parse(attempt)
  const delta = change(attempt)
  if (!start && !next) return
  if (pair.length === 2 && !start) return
  let equation = start ?? next
  if (!equation) return
  let feedback = ''
  if (start && next) {
    // With nonzero integer coefficients these products are exact within the grammar's bounds.
    const equivalent = (start.c - start.b) * next.a === (next.c - next.b) * start.a
    if (equivalent) equation = next
    feedback = equivalent
      ? say(
          'Both equations have the same solution.',
          'दोनों समीकरणों का हल एक ही है।',
          'Dono equations ka solution same hai.'
        )
      : say(
          'That step changes the solution. Try again from',
          'इससे हल बदल जाता है। यहाँ से फिर कोशिश करें',
          'Is step se solution badal gaya. Yahan se dobara try karo'
        )
  } else if (start && delta !== undefined && start.b !== 0) {
    const result = { ...start, b: start.b + delta, c: start.c + delta }
    const worked = display(result)
    if (result.b === 0) {
      equation = result
      feedback = say('The constants cancel.', 'स्थिर पद कट गए।', 'Constant cancel ho gaya.')
    } else {
      feedback = `${worked}. ${say('This keeps the equation balanced but leaves a constant next to the x term. Go back to', 'संतुलन बना है, लेकिन स्थिर पद अभी बाकी है। फिर से देखें', 'Balance bana hai, lekin constant abhi bhi hai. Wapas dekho')}`
    }
  } else if (start && start.b === 0 && /^([+-]?\d{1,6})$/.test(input)) {
    const divisor = Number(input)
    if (divisor === start.a && start.c % divisor === 0) {
      equation = { a: 1, b: 0, c: start.c / divisor }
      feedback = say(
        'That divides out the coefficient.',
        'गुणांक हट गया।',
        'Coefficient cancel ho gaya.'
      )
    } else if (divisor === start.a) {
      const fraction = `x = ${start.c} / (${divisor})`
      return {
        q,
        source: 'Algebra check',
        mode: 'Guide',
        text: `${fraction}\n\n${say('Can you simplify the fraction?', 'क्या आप भिन्न को सरल कर सकते हैं?', 'Kya fraction simplify kar sakte ho?')}`,
      }
    } else
      feedback = say(
        'To get a coefficient of 1, divide by the coefficient of x.',
        'गुणांक 1 बनाने के लिए x के गुणांक से भाग दें।',
        'Coefficient 1 karne ke liye x ke coefficient se divide karo.'
      )
  } else if (!next) return
  const { a, b, c } = equation
  const step = display(equation)
  if (b === 0 && a === 1 && !start) return
  const hint = b
    ? say(
        `What number cancels ${b} when added to both sides? Type a signed number or the next equation.`,
        `दोनों तरफ कौन सी संख्या जोड़ने से ${b} शून्य बनेगा? चिह्न सहित संख्या या अगला समीकरण लिखें।`,
        `Dono sides par kya add karein taaki ${b} zero ho jaye? Sign ke saath number ya next equation likho.`
      )
    : a !== 1
      ? say(
          `What should you divide both sides by? Enter the divisor or the next equation.`,
          'दोनों तरफ किस संख्या से भाग देने पर केवल x बचेगा? अगला समीकरण लिखें।',
          'Kis number se dono sides divide karoge taaki sirf x bache? Next equation likho.'
        )
      : say(
          `Check by substituting ${c} for x in the original equation.`,
          `मूल समीकरण में x की जगह ${c} रखकर जाँचें।`,
          `Original equation mein x ki jagah ${c} rakh kar check karo.`
        )
  return {
    q,
    source: 'Algebra check',
    mode: 'Guide',
    text: [feedback, step, hint].filter(Boolean).join('\n\n'),
    equation: b !== 0 || a !== 1 ? equation : undefined,
  }
}
