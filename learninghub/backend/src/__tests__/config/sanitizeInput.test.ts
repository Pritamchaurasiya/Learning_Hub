import { sanitizeInput } from '../../config/security'

describe('sanitizeInput event-handler boundary', () => {
  it('preserves math and prose words ending in "on" before "="', () => {
    const input = 'constant = 5, position = 0, component = x, money = 10, python = 3, version = 2'
    expect(sanitizeInput(input)).toBe(input)
  })

  it('still strips inline HTML event handlers and script tags', () => {
    const cleaned = sanitizeInput('<img src=x onerror=alert(1)> <script>x()</script> ok')
    expect(cleaned.toLowerCase()).not.toContain('onerror=')
    expect(cleaned.toLowerCase()).not.toContain('<script>')
    expect(cleaned).toContain('ok')
  })

  it('strips uppercase and spaced event handler attributes', () => {
    const cleaned = sanitizeInput('<div ONCLICK = "bad()">hi</div>')
    expect(cleaned.toLowerCase()).not.toContain('onclick')
    expect(cleaned).toContain('hi')
  })
})
