import { z } from 'zod'

const detail = z.string().trim().min(1).max(600)
  .refine(text => !/https?:\/\/|\[\d+\]/i.test(text), 'Use the source field for references')
export const researchResult = z.strictObject({
  studies: z.array(z.strictObject({
    source: z.number().int().min(1).max(3),
    finding: detail,
    limitation: detail,
  })).min(1).max(3),
  synthesis: detail,
  uncertainty: detail,
})

export function parseResearch(value: unknown, sourceCount: number) {
  const result = researchResult.parse(value)
  const ids = result.studies.map(study => study.source)
  if (
    !Number.isInteger(sourceCount) || sourceCount < 1 || sourceCount > 3 ||
    ids.length !== sourceCount || new Set(ids).size !== sourceCount ||
    ids.some(id => id > sourceCount)
  ) throw new Error('Research source references do not match')
  return { ...result, studies: [...result.studies].sort((a, b) => a.source - b.source) }
}

export function sourceCount(source: string) {
  const ids = [...source.matchAll(/^\[(\d+)\] /gm)].map(match => Number(match[1]))
  if (ids.length > 3 || ids.some((id, index) => id !== index + 1)) return 0
  return ids.length
}
