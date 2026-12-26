import { describe, expect, it } from 'vitest'
import { renderMarkdown } from './markdown'

describe('renderMarkdown', () => {
  it('renders fenced code blocks with copy button and safe language class', () => {
    const html = renderMarkdown('```ts\nconst x: number = 1\n```')
    expect(html).toContain('copy-code-button')
    expect(html).toContain('language-ts')
    expect(html).toContain('data-code=')
  })

  it('escapes untrusted language tags and strips XSS payloads', () => {
    const html = renderMarkdown(
      '```js" onclick="alert(1)\nconsole.log(1)\n```\n<script>alert(2)</script><img src="x" onerror="alert(3)">'
    )
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelector('script')).toBeNull()
    expect(doc.querySelector('[onclick]')).toBeNull()
    expect(doc.querySelector('[onerror]')).toBeNull()
    expect(doc.querySelector('code')?.className).not.toContain('"')
  })

  it('enforces target="_blank" and rel="noopener noreferrer" on links', () => {
    const html = renderMarkdown('[Docs](https://learninghub-385.pages.dev)')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })
})
