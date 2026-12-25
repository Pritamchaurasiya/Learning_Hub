export async function readTutorStream(response: Response, onChunk: (text: string) => void) {
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get('content-type')?.includes('text/event-stream')
  ) {
    throw new Error('Tutor stream unavailable')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let answer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      buffer += decoder.decode(value, { stream: !done })
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop() ?? ''
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter(line => line.startsWith('data:'))
          .map(line => line.slice(5).trimStart())
          .join('\n')
        if (!data) continue
        if (data.trim() === '[DONE]') {
          if (!answer.trim()) throw new Error('Empty tutor response')
          return answer
        }
        const item: unknown = JSON.parse(data)
        if (
          !item ||
          typeof item !== 'object' ||
          'error' in item ||
          !('text' in item) ||
          typeof item.text !== 'string'
        )
          throw new Error('Tutor interrupted')
        answer += item.text
        onChunk(item.text)
      }
      if (done) throw new Error('Tutor reply was interrupted')
    }
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
