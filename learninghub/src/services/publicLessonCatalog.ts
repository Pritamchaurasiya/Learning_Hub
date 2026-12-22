// The same public titles and stable IDs shipped by the study_focus migration.
// Show them on first paint, even while the API is starting. A successful response
// replaces the entire directory, including when it intentionally contains no rows.
export interface PublicLesson {
  name: string
  slug: string
  lesson: { id: string; title: string }
}

export const starterLessons: PublicLesson[] = [
  ['bsc-agriculture', 'B.Sc. Agriculture', 'Bulk density and pore space'],
  ['bca', 'BCA', 'How instruction pipelines work'],
  ['bitsat', 'BITSAT', 'Derivatives and the chain rule'],
  ['cbse-class-12', 'CBSE Class 12 Boards', 'Composing two functions'],
  ['gate-cse', 'GATE Computer Science', 'Solve divide-and-conquer recurrences'],
  ['jee-advanced', 'JEE Advanced', 'Interference and intensity'],
  ['jee-main', 'JEE Main', 'Rolling without slipping'],
  ['neet-ug', 'NEET-UG', 'Read a velocity graph'],
  ['dsa-software-engineering', 'Software Engineering & DSA', 'Expected and worst-case lookup'],
].map(([slug, name, title]) => ({ slug, name, lesson: { id: `lesson-${slug}`, title } }))

export async function fetchPublicLessons({
  signal,
}: {
  signal: AbortSignal
}): Promise<PublicLesson[]> {
  const response = await fetch(`${import.meta.env.VITE_API_URL}/study/catalog`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(75000)]),
    credentials: 'omit',
  })
  if (!response.ok) throw new Error('Catalog unavailable')
  const result = await response.json()
  if (result?.status === 'error' || !Array.isArray(result?.data) || result.data.length > 48) {
    throw new Error('Invalid catalog')
  }
  const ids = new Set<string>()
  return result.data.map((path: PublicLesson) => {
    const { name, slug, lesson } = path ?? {}
    const { id, title } = lesson ?? {}
    if (
      [name, slug, id, title].some(field => typeof field !== 'string' || !field.trim()) ||
      ids.has(id)
    ) {
      throw new Error('Invalid lesson')
    }
    ids.add(id)
    return { name, slug, lesson: { id, title } }
  })
}
