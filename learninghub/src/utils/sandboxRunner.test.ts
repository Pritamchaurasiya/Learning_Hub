import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  escapeJsonForInlineScript,
  runSandboxedJs,
  runSandboxedJsWithResult,
} from './sandboxRunner'

function extractNonceFromSrcdoc(srcdoc: string): string {
  const match = srcdoc.match(/var nonce = ("(?:\\.|[^"\\])*");/)
  if (!match || !match[1]) {
    throw new Error('Could not find embedded nonce in iframe srcdoc')
  }
  return JSON.parse(match[1]) as string
}

function dispatchSandboxMessage(source: MessageEventSource | null, data: unknown): void {
  window.dispatchEvent(new MessageEvent('message', { source, data }))
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.querySelectorAll('iframe[sandbox]').forEach(el => el.remove())
})

describe('escapeJsonForInlineScript', () => {
  it('escapes HTML breakout characters and Unicode line separators', () => {
    const escaped = escapeJsonForInlineScript('</script><img src=x>&\u2028\u2029')
    expect(escaped).not.toContain('<')
    expect(escaped).not.toContain('>')
    expect(escaped).not.toContain('&')
    expect(escaped).not.toContain('\u2028')
    expect(escaped).not.toContain('\u2029')
    expect(escaped).toContain('\\u003c/script\\u003e')
    expect(escaped).toContain('\\u0026')
    expect(escaped).toContain('\\u2028')
    expect(escaped).toContain('\\u2029')
    expect(JSON.parse(escaped)).toBe('</script><img src=x>&\u2028\u2029')
  })

  it('handles undefined safely', () => {
    expect(escapeJsonForInlineScript(undefined)).toBe('null')
  })
})

describe('runSandboxedJs', () => {
  it('mounts an opaque-origin sandboxed iframe without allow-same-origin', async () => {
    const promise = runSandboxedJs('console.log(1 + 1)', 150)
    const iframe = document.querySelector('iframe[sandbox]')
    expect(iframe).toBeTruthy()
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe?.getAttribute('sandbox')).not.toContain('allow-same-origin')

    const result = await promise
    expect(result.timedOut).toBe(true)
    expect(document.querySelector('iframe[sandbox]')).toBeNull()
  })

  it('injects strict CSP meta and iframe-side caps into srcdoc', async () => {
    const promise = runSandboxedJs('console.log("hi")', 150)
    const iframe = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const srcdoc = iframe.getAttribute('srcdoc') ?? ''

    expect(srcdoc).toContain('<meta http-equiv="Content-Security-Policy"')
    expect(srcdoc).toContain("default-src 'none'")
    expect(srcdoc).toContain("base-uri 'none'")
    expect(srcdoc).toContain("form-action 'none'")
    expect(srcdoc).toContain("connect-src 'none'")
    expect(srcdoc).toContain("img-src 'none'")
    expect(srcdoc).toContain("script-src 'unsafe-inline' 'unsafe-eval'")
    expect(srcdoc).toContain('var maxLogs = 200;')
    expect(srcdoc).toContain('var maxLogLength = 4096;')
    expect(srcdoc).toContain('var maxErrorLength = 2048;')
    expect(srcdoc).toContain('function pushLog(')
    expect(srcdoc).toContain('function truncateText(')

    await promise
  })

  it('escapes case-insensitive </script> breakout payloads inside srcdoc', async () => {
    const malicious = 'console.log("</script><img src=x onerror=alert(1)></SCRIPT>")'
    const promise = runSandboxedJs(malicious, 150)
    const iframe = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const srcdoc = iframe.getAttribute('srcdoc') ?? ''

    expect(srcdoc).toContain('\\u003c/script\\u003e')
    expect(srcdoc).toContain('\\u003c/SCRIPT\\u003e')
    const closingScriptMatches = srcdoc.match(/<\/script>/gi) ?? []
    expect(closingScriptMatches).toHaveLength(1)

    await promise
  })

  it('delivers logs on matching source + nonce and ignores wrong nonce or wrong source', async () => {
    const promise = runSandboxedJs('console.log("ok")', 500)
    const iframe = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const nonce = extractNonceFromSrcdoc(iframe.getAttribute('srcdoc') ?? '')

    // Wrong source with valid nonce must be ignored
    dispatchSandboxMessage(window, { nonce, logs: ['spoofed-source'], error: null })
    // Valid source with wrong nonce must be ignored
    dispatchSandboxMessage(iframe.contentWindow, {
      nonce: 'wrong-nonce',
      logs: ['spoofed-nonce'],
      error: null,
    })

    // Matching source + nonce settles cleanly
    dispatchSandboxMessage(iframe.contentWindow, { nonce, logs: ['ok'], error: null })
    const result = await promise

    expect(result).toEqual({ logs: ['ok'], error: null, timedOut: false })
    expect('hasResult' in result).toBe(false)
    expect('result' in result).toBe(false)
    expect(document.querySelector('iframe[sandbox]')).toBeNull()
  })

  it('enforces parent-side caps on log count, per-log length, and error length', async () => {
    const promise = runSandboxedJs('console.log("spam")', 500)
    const iframe = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const nonce = extractNonceFromSrcdoc(iframe.getAttribute('srcdoc') ?? '')

    const hugeLog = 'L'.repeat(5000)
    const hugeError = 'E'.repeat(3000)
    const logs = Array.from({ length: 250 }, (_, idx) => (idx === 0 ? hugeLog : `line-${idx}`))

    dispatchSandboxMessage(iframe.contentWindow, { nonce, logs, error: hugeError })
    const result = await promise

    expect(result.timedOut).toBe(false)
    expect(result.logs).toHaveLength(200)
    expect(result.logs[0]).toHaveLength(4096)
    expect(result.logs[0]?.endsWith('… [truncated]')).toBe(true)
    expect(result.logs[199]).toBe('line-199')
    expect(result.error).toHaveLength(2048)
    expect(result.error?.endsWith('… [truncated]')).toBe(true)
  })

  it('returns an immediate error when document is unavailable (non-browser guard)', async () => {
    vi.stubGlobal('document', undefined)
    const result = await runSandboxedJs('console.log(1)', 150)
    expect(result).toEqual({
      logs: [],
      error: 'Code sandbox is only available in a browser environment.',
      timedOut: false,
    })
  })

  it('cleans up iframe and resolves with error if mounting throws unexpectedly', async () => {
    vi.spyOn(document.body, 'appendChild').mockImplementationOnce(() => {
      throw new Error('DOM append blocked')
    })

    const result = await runSandboxedJs('console.log(1)', 500)
    expect(result.timedOut).toBe(false)
    expect(result.error).toBe('DOM append blocked')
    expect(document.querySelector('iframe[sandbox]')).toBeNull()
  })
})

describe('runSandboxedJsWithResult', () => {
  it('parses JSON return value separately from console logs without 4096-char truncation', async () => {
    const promise = runSandboxedJsWithResult('return "x".repeat(10000)', 500)
    const iframe = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const nonce = extractNonceFromSrcdoc(iframe.getAttribute('srcdoc') ?? '')
    const largeValue = 'x'.repeat(10000)

    dispatchSandboxMessage(iframe.contentWindow, {
      nonce,
      logs: ['debug message'],
      error: null,
      hasResult: true,
      resultJson: JSON.stringify(largeValue),
    })

    const result = await promise
    expect(result.timedOut).toBe(false)
    expect(result.error).toBeNull()
    expect(result.logs).toEqual(['debug message'])
    expect(result.hasResult).toBe(true)
    expect(result.result).toBe(largeValue)
    expect(document.querySelector('iframe[sandbox]')).toBeNull()
  })

  it('rejects oversized or malformed resultJson defensively on the parent side', async () => {
    const oversizedPromise = runSandboxedJsWithResult('return "a".repeat(300000)', 500)
    const iframe1 = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const nonce1 = extractNonceFromSrcdoc(iframe1.getAttribute('srcdoc') ?? '')
    dispatchSandboxMessage(iframe1.contentWindow, {
      nonce: nonce1,
      logs: [],
      error: null,
      hasResult: true,
      resultJson: `"${'a'.repeat(256 * 1024)}"`,
    })
    const oversizedRes = await oversizedPromise
    expect(oversizedRes.hasResult).toBe(false)
    expect(oversizedRes.result).toBeUndefined()
    expect(oversizedRes.error).toContain('maximum serialized size')

    const malformedPromise = runSandboxedJsWithResult('return {}', 500)
    const iframe2 = document.querySelector('iframe[sandbox]') as HTMLIFrameElement
    const nonce2 = extractNonceFromSrcdoc(iframe2.getAttribute('srcdoc') ?? '')
    dispatchSandboxMessage(iframe2.contentWindow, {
      nonce: nonce2,
      logs: [],
      error: null,
      hasResult: true,
      resultJson: '{bad-json',
    })
    const malformedRes = await malformedPromise
    expect(malformedRes.hasResult).toBe(false)
    expect(malformedRes.result).toBeUndefined()
    expect(malformedRes.error).toContain('Failed to parse sandbox return value')
  })

  it('returns an immediate error when document is unavailable (non-browser guard)', async () => {
    vi.stubGlobal('document', undefined)
    const result = await runSandboxedJsWithResult('return 1', 150)
    expect(result).toEqual({
      logs: [],
      error: 'Code sandbox is only available in a browser environment.',
      timedOut: false,
      hasResult: false,
    })
  })
})
