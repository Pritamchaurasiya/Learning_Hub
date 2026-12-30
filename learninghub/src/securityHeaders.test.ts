import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
const headers = read('public/_headers')
const policy = headers.match(/^ {2}Content-Security-Policy-Report-Only: (.+)$/m)?.[1] ?? ''
const directive = (name: string) =>
  policy
    .split('; ')
    .find(part => part.startsWith(`${name} `))
    ?.split(' ')
    .slice(1) ?? []

describe('Cloudflare Pages Content-Security-Policy', () => {
  it('allows every inline script in index.html by hash', () => {
    const inline = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)]
    expect(inline.length).toBeGreaterThan(0)
    for (const [, body] of inline) {
      const hash = createHash('sha256').update(body).digest('base64')
      expect(directive('script-src')).toContain(`'sha256-${hash}'`)
    }
  })

  it('does not open script execution to inline code or any origin', () => {
    expect(directive('script-src')).not.toContain("'unsafe-inline'")
    expect(directive('script-src')).not.toContain('https:')
    expect(directive('script-src')).not.toContain('*')
    expect(directive('object-src')).toEqual(["'none'"])
  })

  it('allows the third-party scripts the app loads itself', () => {
    // Firebase social sign-in, and Google Analytics after cookie consent
    expect(directive('script-src')).toContain('https://apis.google.com')
    expect(directive('script-src')).toContain('https://www.googletagmanager.com')
    expect(directive('connect-src')).toContain('https://*.google-analytics.com')
  })

  it('fits in one Cloudflare header line', () => {
    const line = headers.split('\n').find(l => l.includes('Content-Security-Policy-Report-Only: '))
    expect(line?.length).toBeLessThan(2000)
  })
})
