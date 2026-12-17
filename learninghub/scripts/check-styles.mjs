// Exercise the compiled app, including CSS extraction and the lazy recovery bundle.
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { preview } from 'vite'

const origin = 'http://127.0.0.1:5193'
const server = await preview({
  preview: { host: '127.0.0.1', port: 5193, strictPort: true, open: false },
})
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  for (const [path, width, fault] of [
    ['/', 1440, null],
    ['/auth', 320, null],
    ['/auth?mode=signup', 768, null],
    ['/', 320, 'html'],
    ['/auth', 375, 'html'],
    ['/auth?mode=signup', 1440, 'offline'],
    ['/', 768, 'empty'],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 820 },
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
      colorScheme: width === 768 ? 'dark' : 'light',
    })
    page.setDefaultTimeout(12000)
    await page.addInitScript(() => {
      localStorage.setItem('lh_location_permission_requested', 'true')
      localStorage.setItem('cookieConsent', 'rejected')
    })
    // Hold the live directory until the student can filter the initial public titles.
    let release
    const catalogReady = new Promise(resolve => { release = resolve })
    let recoveryRequests = 0
    let cssRequests = 0
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/study/catalog')) {
        await catalogReady
        return route.fulfill({
          json: {
            status: 'success',
            data: [
              {
                slug: 'bca',
                name: 'BCA',
                lesson: { id: 'lesson-bca', title: 'Computer architecture' },
              },
            ],
          },
        })
      }
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
      if (url.pathname.includes('/style-recovery-')) recoveryRequests++
      if (url.pathname.endsWith('.css')) {
        cssRequests++
        if (fault === 'html')
          return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html></html>' })
        if (fault === 'offline') return route.abort()
        if (fault === 'empty')
          return route.fulfill({ contentType: 'text/css', body: '/* incomplete */' })
      }
      return route.continue()
    })
    console.log('Checking', path, width, fault ?? 'healthy')
    await page.goto(origin + path)
    await page.waitForFunction(
      () =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--learninghub-styles')
          .trim() === 'ready'
    )
    if (path === '/') {
      await page.getByRole('button', { name: 'Degrees' }).click()
      await page.locator('a[href*="lesson-bca"]').waitFor()
      assert.equal(await page.locator('.lh-lessons > a').count(), 2)
      release()
      await page.getByText('Computer architecture', { exact: true }).waitFor()
      assert.equal(await page.locator('.lh-lessons > a').count(), 1)
      assert.equal(
        await page.locator('.lh-columns').evaluate(el => getComputedStyle(el).display),
        'grid'
      )
    } else {
      const input = page.locator('#auth-email')
      await input.fill('learner@example.invalid')
      assert.ok(await input.evaluate(el => el.getBoundingClientRect().height >= 44))
      assert.equal(await input.inputValue(), 'learner@example.invalid')
    }
    assert.ok(cssRequests > 0)
    assert.equal(recoveryRequests, fault ? 1 : 0)
    assert.equal(await page.locator('style[data-recovered]').count(), fault ? 1 : 0)
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflows horizontally'
    )
    await page.close()
  }
} finally {
  await browser?.close()
  server.httpServer.close()
}
