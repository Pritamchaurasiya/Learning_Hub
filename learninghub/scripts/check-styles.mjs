// Exercise the compiled app, including CSS extraction and the lazy recovery bundle.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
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
    ['/', 1024, null],
    ['/', 1920, null],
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
    const scripts = new Set()
    let recoveryRequests = 0
    let cssRequests = 0
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.pathname.endsWith('/study/catalog'))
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
      if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
      if (url.pathname.startsWith('/assets/') && url.pathname.endsWith('.js')) {
        scripts.add(url.pathname)
      }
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
    if (path === '/' && width === 1440 && !fault) {
      // Count the actual requests, including static imports missing from modulepreload.
      const gzipBytes = [...scripts].reduce(
        (total, name) => total + gzipSync(readFileSync(`dist${name}`)).length,
        0
      )
      console.log(`Home JavaScript: ${scripts.size} files, ${gzipBytes} gzip bytes`)
      assert.ok(
        gzipBytes <= 340_000,
        `Home JS gzip budget exceeded: ${gzipBytes} > 340000 bytes`
      )
      const eager = [...scripts].filter(name =>
        /^\/assets\/(charts|pdf|editor|pyqData)-/.test(name)
      )
      assert.deepEqual(eager, [], 'Home should not load chart, PDF, editor or paper data bundles')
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

  // A clean install must support the first practice visit without fetching
  // unrelated tools or any private API response into Cache Storage.
  const context = await browser.newContext({ serviceWorkers: 'allow' })
  const first = await context.newPage()
  first.setDefaultTimeout(60000)
  await first.goto(origin)
  await first.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const cached = await first.evaluate(async () =>
    (
      await Promise.all(
        (await caches.keys()).map(async name =>
          (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)
        )
      )
    ).flat()
  )
  assert.ok(cached.some(path => path.startsWith('/assets/PracticePage-')))
  assert.ok(cached.some(path => path.startsWith('/assets/TutorPage-')))
  assert.ok(cached.some(path => path.startsWith('/assets/GraphLab-')))
  assert.ok(cached.some(path => path.startsWith('/assets/ReviewPanel-')))
  assert.ok(!cached.some(path => /^\/(api\/|assets\/(charts|pdf|editor|pyqData)-)/.test(path)))
  await context.setOffline(true)
  const offline = await context.newPage()
  offline.setDefaultTimeout(12000)
  await offline.goto(origin + '/practice?track=engineering')
  await offline.getByRole('button', { name: 'Binary search', exact: true }).click()
  await offline.getByText('Correct!', { exact: true }).waitFor()
  console.log('Offline practice passed with', cached.length, 'cached assets')

  // Offline Tutor must also work after a fresh install and reload.
  const tutor = await context.newPage()
  tutor.setDefaultTimeout(15000)
  await tutor.goto(origin + '/ai-tutor')
  await tutor.getByRole('button', { name: 'Local', exact: true }).waitFor()
  await tutor.getByRole('button', { name: 'Quiz', exact: true }).click()
  await tutor.getByRole('button', { name: /Velocity graphs$/ }).click()
  await tutor.getByRole('button', { name: 'B 6 m', exact: true }).click()
  await tutor.getByText('Correct.', { exact: true }).waitFor()
  await tutor.reload()
  await tutor.getByRole('button', { name: 'Download lessons' }).click()
  await tutor.getByRole('button', { name: 'Download study book' }).waitFor()
  console.log('Offline tutor passed after a fresh install and reload')
  await context.close()
} finally {
  await browser?.close()
  server.httpServer.close()
}
