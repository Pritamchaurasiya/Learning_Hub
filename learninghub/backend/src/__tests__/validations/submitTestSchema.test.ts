import { submitTestSchema } from '../../validations/schemas'

const validRequest = (body: Record<string, unknown> = {}) =>
  submitTestSchema.safeParse({
    params: { id: 'test-1' },
    body: { answers: {}, ...body },
  })

describe('submitTestSchema telemetry limits', () => {
  it('keeps optional timing metadata optional', () => {
    expect(validRequest().success).toBe(true)
  })

  it('accepts the seven-day timing boundary', () => {
    const result = validRequest({
      timeTaken: 604800,
      timesSpent: { 'question-1': 604800 },
    })

    expect(result.success).toBe(true)
  })

  it('rejects total elapsed time beyond seven days', () => {
    const result = validRequest({ timeTaken: 604801 })

    expect(result.success).toBe(false)
  })

  it('rejects per-question time beyond seven days', () => {
    const result = validRequest({ timesSpent: { 'question-1': 604801 } })

    expect(result.success).toBe(false)
  })

  it('rejects more than 500 per-question timing entries', () => {
    const timesSpent = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`question-${index + 1}`, 30])
    )
    const result = validRequest({ timesSpent })

    expect(result.success).toBe(false)
  })

  it('rejects more than 500 per-question confidence entries', () => {
    const confidences = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`question-${index + 1}`, 'MEDIUM'])
    )
    const result = validRequest({ confidences })

    expect(result.success).toBe(false)
  })
})
