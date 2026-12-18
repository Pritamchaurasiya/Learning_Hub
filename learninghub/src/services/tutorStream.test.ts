import { expect, it } from 'vitest'
import { readTutorStream } from './tutorStream'
const stream = (input: string) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const b of new TextEncoder().encode(input)) controller.enqueue(Uint8Array.of(b))
        controller.close()
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } }
  )
it('decodes a split Unicode stream across CRLF boundaries', async () => {
  const chunks: string[] = []
  const text = await readTutorStream(
    stream('data: {"text":"Δx"}\r\n\r\ndata: {"text":" = 8 m"}\n\ndata: [DONE]\n\n'),
    s => chunks.push(s)
  )
  expect(text).toBe('Δx = 8 m')
  expect(chunks.join('')).toBe(text)
})
it('rejects HTTP errors, interrupted, empty and failed streams', async () => {
  for (const r of [
    new Response('denied', { status: 403 }),
    stream('data: {"text":"a"}\n\n'),
    stream('data: [DONE]\n\n'),
    stream('data: {"error":"failed"}\n\n'),
  ]) {
    await expect(readTutorStream(r, () => undefined)).rejects.toThrow()
  }
})
