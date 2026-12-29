import { MockAIAdapter } from '../../src/services/ai/MockAIAdapter'
import { AIServiceFactory } from '../../src/services/ai/AIServiceFactory'
import { GeminiAdapter } from '../../src/services/ai/GeminiAdapter'
import { OpenAIAdapter } from '../../src/services/ai/OpenAIAdapter'
import { AnthropicAdapter } from '../../src/services/ai/AnthropicAdapter'
import { OllamaAdapter } from '../../src/services/ai/OllamaAdapter'
import { GroqAdapter } from '../../src/services/ai/GroqAdapter'
import type { IAIAgent } from '../../src/services/ai/AIAgent'

describe('AI Adapters', () => {
  describe('MockAIAdapter', () => {
    let adapter: MockAIAdapter

    beforeEach(() => {
      adapter = new MockAIAdapter()
    })

    it('generates mock text response with usage metrics', async () => {
      const result = await adapter.generateText('Explain binary search')
      expect(result.text).toBeDefined()
      expect(result.text).toContain('mocked AI text response')
      expect(result.usage).toBeDefined()
      expect(result.usage?.totalTokens).toBeGreaterThan(0)
    })

    it('generates chat responses based on user query', async () => {
      const chatResult = await adapter.generateChat([
        { role: 'user', content: 'hello world in js' },
      ])
      expect(chatResult.text).toContain('helloWorld')
      expect(chatResult.usage?.totalTokens).toBe(40)
    })

    it('streams chat chunks correctly', async () => {
      const stream = adapter.generateChatStream([{ role: 'user', content: 'tell me a story' }])
      const chunks: string[] = []

      for await (const chunk of stream) {
        chunks.push(chunk)
      }

      expect(chunks.length).toBeGreaterThan(0)
      const fullText = chunks.join('')
      expect(fullText).toContain('This is a mocked AI chat response')
    })

    it('generates structured JSON for subjective answer grading', async () => {
      const gradingPrompt = 'Grade the following subjective answer for question 1'
      const jsonResult = await adapter.generateJSON<{ score: number; feedback: string }>(
        gradingPrompt
      )

      expect(jsonResult.score).toBe(5)
      expect(jsonResult.feedback).toContain('[MOCK]')
    })

    it('generates structured JSON for test creation', async () => {
      const testPrompt = 'Generate a 5 question quiz on Python'
      const jsonResult = await adapter.generateJSON<{ questions: any[] }>(testPrompt)

      expect(jsonResult.questions).toHaveLength(5)
      expect(jsonResult.questions[0].options).toHaveLength(4)
      expect(jsonResult.questions[0].correct_option_id).toBe('a')
    })
  })

  describe('AIServiceFactory', () => {
    it('returns MockAIAdapter when mock provider is configured', () => {
      AIServiceFactory.initialize('mock')
      const agent = AIServiceFactory.getAgent()
      expect(agent).toBeDefined()
    })
  })

  describe('GeminiAdapter Configuration', () => {
    it('throws error when GEMINI_API_KEY is missing', () => {
      const originalKey = process.env.GEMINI_API_KEY
      delete process.env.GEMINI_API_KEY

      expect(() => new GeminiAdapter()).toThrow(/GEMINI_API_KEY is missing/)

      process.env.GEMINI_API_KEY = originalKey
    })

    it('initializes cleanly when API key is provided', () => {
      const adapter = new GeminiAdapter('test-gemini-key-12345', 'gemini-2.0-flash')
      expect(adapter).toBeDefined()
    })
  })

  describe('GeminiAdapter stream cancellation', () => {
    it('passes the caller AbortSignal to the Gemini SDK stream request', async () => {
      const adapter = new GeminiAdapter('test-gemini-key-12345', 'gemini-2.0-flash')
      const controller = new AbortController()
      const sendMessageStream = jest.fn().mockResolvedValue({
        stream: (async function* () {
          yield { text: () => 'Gemini chunk' }
        })(),
      })
      const client = (adapter as unknown as {
        ai: { getGenerativeModel: jest.Mock }
      }).ai

      client.getGenerativeModel = jest.fn().mockReturnValue({
        startChat: jest.fn().mockReturnValue({ sendMessageStream }),
      })

      const stream = adapter.generateChatStream(
        [{ role: 'user', content: 'Explain recursion' }],
        { signal: controller.signal }
      )

      await expect(stream.next()).resolves.toEqual({
        value: 'Gemini chunk',
        done: false,
      })
      await stream.return(undefined)

      expect(sendMessageStream).toHaveBeenCalledWith('Explain recursion', {
        signal: controller.signal,
      })
    })
  })

  describe('HTTP AI adapter stream cancellation', () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    const providerCases: Array<{
      name: string
      createAdapter: () => IAIAgent
      responseBody: string
      expectedChunk: string
    }> = [
      {
        name: 'OpenAI',
        createAdapter: () =>
          new OpenAIAdapter('test-openai-key', 'gpt-4o-mini', 'https://openai.example/v1'),
        responseBody:
          'data: {"choices":[{"delta":{"content":"OpenAI chunk"}}]}\n\ndata: [DONE]\n',
        expectedChunk: 'OpenAI chunk',
      },
      {
        name: 'Anthropic',
        createAdapter: () =>
          new AnthropicAdapter('test-anthropic-key', 'claude-test', 'https://anthropic.example/v1'),
        responseBody:
          'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Anthropic chunk"}}\n',
        expectedChunk: 'Anthropic chunk',
      },
      {
        name: 'Groq',
        createAdapter: () =>
          new GroqAdapter('test-groq-key', 'llama-3.3-70b-versatile', 'https://groq.example/openai/v1'),
        responseBody:
          'data: {"choices":[{"delta":{"content":"Groq chunk"}}]}\\n\\ndata: [DONE]\\n',
        expectedChunk: 'Groq chunk',
      },
      {
        name: 'Ollama',
        createAdapter: () => new OllamaAdapter('http://ollama.example', 'llama3.3'),
        responseBody: '{"message":{"content":"Ollama chunk"},"done":true}\n',
        expectedChunk: 'Ollama chunk',
      },
    ]

    it.each(providerCases)(
      '$name forwards the caller AbortSignal to fetch',
      async ({ createAdapter, responseBody, expectedChunk }) => {
        const fetchSpy = jest
          .spyOn(globalThis, 'fetch')
          .mockResolvedValue(new Response(responseBody, { status: 200 }))
        const controller = new AbortController()
        const adapter = createAdapter()
        const stream = adapter.generateChatStream!(
          [{ role: 'user', content: 'Explain recursion' }],
          {
            signal: controller.signal,
          }
        )
        const chunks: string[] = []

        for await (const chunk of stream) {
          chunks.push(chunk)
        }

        expect(chunks).toEqual([expectedChunk])
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.any(String),
          expect.objectContaining({ signal: controller.signal })
        )
      }
    )
  })
  describe('GroqAdapter stream reader cleanup', () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it('cancels and releases the response reader when the consumer stops early', async () => {
      const cancel = jest.fn()
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              'data: {"choices":[{"delta":{"content":"first chunk"}}]}\\n'
            )
          )
        },
        cancel,
      })
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(body, { status: 200 })
      )
      const abortController = new AbortController()
      const adapter = new GroqAdapter(
        'test-groq-key',
        'llama-3.3-70b-versatile',
        'https://groq.example/openai/v1'
      )
      const stream = adapter.generateChatStream(
        [{ role: 'user', content: 'Explain recursion' }],
        { signal: abortController.signal }
      )

      await expect(stream.next()).resolves.toEqual({
        value: 'first chunk',
        done: false,
      })
      await stream.return(undefined)

      expect(fetchSpy).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ signal: abortController.signal })
      )
      expect(cancel).toHaveBeenCalledTimes(1)
      expect(body.locked).toBe(false)
    })
  })

})
