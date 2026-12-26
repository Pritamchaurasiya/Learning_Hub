import { mockStudyPaths } from './study-fixture'
import { test, expect } from '@playwright/test'

test('daily review session saves answers and shows a summary on mobile', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 375, height: 760 })
  await context.addInitScript(() => {
    localStorage.setItem('cookieConsent', 'accepted')
    if (sessionStorage.getItem('review-test-seeded')) return
    sessionStorage.setItem('review-test-seeded', '1')
    const quiz = {
      prompt: 'What is 2 + 2?',
      choices: ['2', '3', '4', '5'],
      correct: 2,
      hint: 'Add.',
      why: '2 + 2 = 4.',
    }
    localStorage.setItem(
      'learninghub-tutor-review-v1',
      JSON.stringify([
        { id: '123e4567-e89b-42d3-a456-426614174000', quiz, due: 0, step: 0 },
        {
          id: '123e4567-e89b-42d3-a456-426614174001',
          quiz: { ...quiz, prompt: 'Second question' },
          due: 1,
          step: 0,
        },
      ])
    )
  })
  await page.goto('/ai-tutor')
  await page.getByRole('button', { name: 'Open study tools' }).click()
  await page.getByRole('button', { name: /Review queue/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('2 due now · 2 before today')).toBeVisible()
  await dialog.getByText('View scheduled workload').click()
  await expect(
    dialog.getByRole('region', { name: '7-day review planner' }).getByRole('listitem')
  ).toHaveCount(7)
  const readiness = dialog.getByRole('region', { name: 'Review readiness' })
  await expect(readiness.getByText('2 cards are due for review.')).toBeVisible()
  await readiness.getByRole('button', { name: 'Review suggested card' }).click()
  await expect(dialog.getByRole('heading', { name: 'What is 2 + 2?' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Get a hint' }).click()
  await dialog.getByRole('button', { name: 'C 4' }).click()
  await dialog.getByRole('button', { name: 'Back to reviews' }).click()
  await expect(readiness.getByText('1 card is due for review.')).toBeVisible()
  await page.evaluate(() => {
    const key = 'learninghub-tutor-review-v1'
    const cards = JSON.parse(localStorage.getItem(key) ?? '[]') as { due: number; step: number }[]
    cards[0].due = 0
    cards[0].step = 0
    localStorage.setItem(key, JSON.stringify(cards))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Open study tools' }).click()
  await page.getByRole('button', { name: /Review queue/ }).click()
  await dialog.getByRole('button', { name: 'Start daily session' }).click()
  await expect(dialog.getByText('Daily session · Card 1 of 2')).toBeVisible()
  await dialog.getByRole('button', { name: 'C 4' }).click()
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Open study tools' }).click()
  await page.getByRole('button', { name: /Review queue/ }).click()
  await dialog.getByRole('button', { name: 'Resume daily session' }).click()
  await expect(dialog.getByText('Correct.', { exact: false })).toBeVisible()
  await dialog.getByRole('button', { name: 'Continue session' }).click()
  await dialog.getByRole('button', { name: 'A 2' }).click()
  await dialog.getByRole('button', { name: 'Continue session' }).click()
  await expect(dialog.getByText('Session complete')).toBeVisible()
  await expect(dialog.getByText('1 correct · 1 incorrect · 0 skipped')).toBeVisible()
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('learninghub-tutor-review-v1') ?? '[]')
  )
  expect(saved[0].step).toBe(1)
  expect(saved[1].step).toBe(0)
})

test('account review queue imports device cards and retains review progress', async ({
  page,
  context,
}) => {
  const owner = 'test-user-1'
  const card = {
    id: '123e4567-e89b-42d3-a456-426614174000',
    quiz: {
      prompt: 'What is 2 + 2?',
      choices: ['2', '3', '4', '5'],
      correct: 2,
      hint: 'Add.',
      why: '2 + 2 = 4.',
    },
    due: 0,
    step: 0,
  }
  let snapshot = { owner, revision: 0, cards: [] as (typeof card)[] }
  await context.addInitScript(
    ({ owner, card }) => {
      localStorage.setItem('cookieConsent', 'accepted')
      localStorage.setItem(
        'learninghub-storage',
        JSON.stringify({
          state: {
            auth: {
              isAuthenticated: true,
              user: { id: owner, email: 'student@example.invalid', role: 'STUDENT' },
            },
          },
          version: 0,
        })
      )
      localStorage.setItem('learninghub-tutor-review-v1', JSON.stringify([card]))
    },
    { owner, card }
  )
  await page.route('**/auth/me', route =>
    route.fulfill({
      json: {
        status: 'success',
        data: { user: { id: owner, email: 'student@example.invalid', role: 'STUDENT' } },
      },
    })
  )
  await page.route('**/csrf-token', route =>
    route.fulfill({
      json: { status: 'success', data: { csrfToken: 'test-token' } },
    })
  )
  await page.route('**/ai/tutor/review-queue', async route => {
    if (route.request().method() === 'PUT') {
      const update = route.request().postDataJSON() as typeof snapshot
      expect(update.owner).toBe(owner)
      expect(update.revision).toBe(snapshot.revision)
      snapshot = { ...update, revision: update.revision + 1 }
    }
    await route.fulfill({ json: { status: 'success', data: snapshot } })
  })
  await page.goto('/ai-tutor')
  await page.getByRole('button', { name: /Review queue/ }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Use account queue' }).click()
  await dialog.getByRole('button', { name: 'Import this browser’s cards' }).click()
  await dialog.getByRole('button', { name: 'Review next card' }).click()
  await dialog.getByRole('button', { name: 'C 4' }).click()
  await expect(dialog.getByRole('status').filter({ hasText: 'Correct.' })).toBeVisible()
  expect(snapshot.cards[0].step).toBe(1)
  expect(snapshot.revision).toBe(2)
})

test('guests can practise locally, use a hint and explore a tangent on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 })
  const requests: string[] = []
  page.on('request', req => {
    if (req.url().includes('/api/studio/')) requests.push(req.url())
  })
  await page.goto('/ai-tutor')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await expect(button('Live AI')).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('auth:session-expired')))
  await button('Live AI').click()
  await button('Quiz').click()
  await button('Velocity graphs').click()
  await expect(page.getByText(/total distance is/)).toHaveCount(0)
  await button('Get a hint').click()
  await expect(page.getByText(/negative sign/)).toBeVisible()
  await button('B 6 m').click()
  await expect(page.getByText('Correct.', { exact: true })).toBeVisible()
  await expect(button('A 18 m')).toBeDisabled()
  await button('Save for review').click()
  await expect(page.getByText('Review queue updated on this device.')).toBeVisible()
  await page.reload()
  await button('Open study tools').click()
  await button('Review queue 1 due').click()
  await button('Review next card').click()
  await button('B 6 m').click()
  await expect(page.getByRole('dialog').getByText(/Correct\./)).toBeVisible()
  await button('Back to reviews').click()
  await expect(page.getByRole('dialog')).toContainText('0 due · 1 saved')
  await button('Close').click()
  await button('Open graph lab').click()
  await expect(page.getByRole('dialog')).toContainText('Tangent slope = 2')
  await page.getByRole('slider', { name: /Point x/ }).press('ArrowRight')
  await expect(page.getByRole('dialog')).toContainText('Tangent slope = 2.5.')
  await button('Close').click()
  await button('Guide').click()
  const input = page.getByRole('textbox', { name: 'Message your tutor' })
  await input.fill('2x + 5 = 13 -> 2x = 18')
  await button('Send message').click()
  await expect(page.getByText(/That step changes the solution/)).toBeVisible()
  await input.fill('2x = 8')
  await button('Send message').click()
  await expect(page.getByText(/Both equations have the same solution/)).toBeVisible()
  await expect(page).toHaveURL(/\/ai-tutor$/)
  expect(requests).toEqual([])
})

test('a private draft is separate from research and the language survives reload', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 670 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/ai-tutor')
  const editor = page.getByRole('textbox', { name: 'Message your tutor' })
  await expect(editor).toHaveCSS('color-scheme', 'dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(editor).toHaveCSS('color-scheme', 'light')
  await page.getByLabel('Reply language').selectOption({ label: 'Hinglish' })
  await editor.fill('Explain leader election')
  await page.getByRole('button', { name: 'Research', exact: true }).click()
  await expect(editor).toHaveValue('')
  await editor.fill('memory and recall')
  await page.getByRole('button', { name: 'Guide', exact: true }).click()
  await expect(editor).toHaveValue('Explain leader election')
  await page.reload()
  await expect(editor).toHaveValue('')
  await expect(page.getByLabel('Reply language')).toHaveValue('Hinglish')
})
test('Verify code copy functionality in AI Tutor', async ({ page, context }) => {
  // Increase the overall test timeout for streaming + rendering
  test.setTimeout(120_000)

  // Grant clipboard permissions for Chromium-based browsers
  if (context.browser()?.browserType().name() === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  }

  // ──────────────────────────────────────────────────────────
  // Step 1: Login via UI (Mocked)
  // ──────────────────────────────────────────────────────────
  await page.route('**/auth/login', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'success',
        data: {
          user: { id: 'test-user-1', email: 'student@learninghub.com', role: 'STUDENT' },
          tokens: { accessToken: 'mock' },
        },
      }),
    })
  })

  await page.route('**/auth/me', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'success',
        data: { user: { id: 'test-user-1', email: 'student@learninghub.com', role: 'STUDENT' } },
      }),
    })
  })

  await context.addInitScript(() => {
    window.localStorage.setItem('cookieConsent', 'accepted')
    window.localStorage.setItem(
      'learninghub-storage',
      JSON.stringify({
        state: {
          auth: {
            isAuthenticated: true,
            user: { id: 'test-user-1', email: 'student@learninghub.com', role: 'STUDENT' },
          },
        },
        version: 0,
      })
    )
  })

  // Mock notifications to prevent 401 redirects from useNotificationConnection globally
  await page.route('**/notifications*', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ status: 'success', data: { notifications: [], count: 0 } }),
    })
  })

  await mockStudyPaths(page)

  // Mock AI Tutor sessions
  await page.route('**/ai/tutor/sessions', async route => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: [
            { id: 'mock-session-1', title: 'Mock Session', updatedAt: new Date().toISOString() },
          ],
        }),
      })
    } else {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            id: 'mock-session-1',
            title: 'Mock Session',
            updatedAt: new Date().toISOString(),
          },
        }),
      })
    }
  })

  await page.route('**/ai/tutor/sessions/*', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'success',
        data: { id: 'mock-session-1', title: 'Mock Session', messages: [] },
      }),
    })
  })

  await page.goto('http://localhost:3000/dashboard')
  await expect(page).toHaveURL(/.*dashboard/, { timeout: 30_000 })

  // ──────────────────────────────────────────────────────────
  // Step 2: Dismiss Cookie Preferences modal if present
  // ──────────────────────────────────────────────────────────
  const cookieAcceptBtn = page.getByRole('button', { name: 'Accept All' })
  if (await cookieAcceptBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await cookieAcceptBtn.click()
    // Wait for modal to disappear
    await cookieAcceptBtn.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
  }

  // ──────────────────────────────────────────────────────────
  // Step 3: Navigate to AI Tutor
  // ──────────────────────────────────────────────────────────
  await page.goto('http://localhost:3000/ai-tutor')

  if (await cookieAcceptBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await cookieAcceptBtn.click()
    await cookieAcceptBtn.waitFor({ state: 'hidden', timeout: 5_000 }).catch(() => {})
  }

  await page.getByRole('link', { name: 'Saved chats' }).click()
  await expect(page).toHaveURL(/ai-tutor\/chats/)

  // Mock AI Chat to return a deterministic code block instantly (SSE format)
  await page.route('**/ai/tutor/stream*', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: `data: {"text":"Here is your hello world:\\n\\n\`\`\`javascript\\nconsole.log(\\"Hello, World!\\");\\n\`\`\`\\n"}\n\ndata: [DONE]\n\n`,
    })
  })

  // Wait for the chat textarea to be ready
  await expect(page.getByText('Continuing our session. How can I help you further?')).toBeVisible({
    timeout: 30_000,
  })
  const inputLocator = page.getByRole('textbox', { name: 'Message your tutor' })
  await expect(inputLocator).toBeEditable()

  // ──────────────────────────────────────────────────────────
  // Step 4: Send a message that triggers a code-block response
  // ──────────────────────────────────────────────────────────
  await inputLocator.fill('Write a simple hello world function in javascript')
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeEnabled()
  await inputLocator.press('Enter')

  // ──────────────────────────────────────────────────────────
  // Step 5: Wait for the code block to appear in the DOM
  //
  // The copy button is inside a wrapper with `opacity-0` that
  // only becomes `opacity-100` on hover. Playwright's "visible"
  // check requires `opacity > 0`, so we first wait for the
  // button to be *attached* to the DOM, then hover to reveal it.
  // ──────────────────────────────────────────────────────────
  const copyButtonLocator = page.locator('.copy-code-button').last()

  // Wait for the button element to exist in DOM (attached), not necessarily visible
  await copyButtonLocator.waitFor({ state: 'attached', timeout: 45_000 })

  // Hover over the code block container (the .group parent) to trigger opacity-100
  const codeBlockContainer = page.locator('.copy-code-button').last().locator('..')
  // The parent of .copy-code-button is the inner div; the .group is 2 levels up
  const groupContainer = codeBlockContainer.locator('..')
  await groupContainer.hover()

  // Now the button should be visible after hover triggers group-hover:opacity-100
  await copyButtonLocator.waitFor({ state: 'visible', timeout: 10_000 })

  // ──────────────────────────────────────────────────────────
  // Step 6: Click copy and verify
  // ──────────────────────────────────────────────────────────
  await copyButtonLocator.click({ force: true })

  // Verify the button text changes to "Copied!"
  await expect(copyButtonLocator).toContainText('Copied!', { timeout: 5_000 })

  // Verify clipboard content (Chromium only — other browsers may not support this)
  if (context.browser()?.browserType().name() === 'chromium') {
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText())
    expect(clipboardText).toContain('Hello, World!')
  }
})

test('research compares approved sources, generates practice and exports an opt-in offline copy', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const topic = 'Spaced repetition'
  const wiki = {
    tool: 'wiki',
    title: topic,
    url: 'https://en.wikipedia.org/wiki/Spaced_repetition',
    excerpt: 'Practice at increasing intervals.',
    detail: 'Encyclopedia excerpt',
  }
  const repo = {
    tool: 'github',
    title: 'open-spaced-repetition/fsrs4anki',
    url: 'https://github.com/open-spaced-repetition/fsrs4anki',
    excerpt: 'An implementation of a spaced repetition scheduler.',
    detail: 'Code example',
  }
  const modes: string[] = []
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.route('**/api/studio/session', route => route.fulfill({ json: { profile: 'device' } }))
  await page.route('**/api/studio/discover', route => {
    expect(route.request().postDataJSON()).toEqual({ topic, tools: ['papers', 'wiki', 'github'] })
    return route.fulfill({
      json: { results: [wiki, repo], unavailable: ['papers'], unconfigured: [] },
    })
  })
  await page.route('**/api/studio/coach', route => {
    const body = route.request().postDataJSON()
    modes.push(body.mode)
    expect(body.history).toEqual([])
    expect(body.source).toContain('[1] Wikipedia')
    expect(body.depth).toBe('deep')
    if (body.mode === 'Quiz')
      return route.fulfill({
        json: {
          quiz: {
            prompt: 'What changes between reviews?',
            choices: ['Intervals', 'Page size', 'Ink', 'Font'],
            correct: 0,
            hint: 'Think about time.',
            why: 'Reviews are spaced apart.',
          },
        },
      })
    return route.fulfill({
      json: {
        research: {
          studies: [
            { source: 1, finding: 'Practice is spaced out.', limitation: 'Short excerpt.' },
            { source: 2, finding: 'A scheduler is available.', limitation: 'No outcome measured.' },
          ],
          synthesis: 'Scheduling supports repeated practice.',
          uncertainty: 'Effect sizes are unknown.',
        },
      },
    })
  })
  await page.goto('/ai-tutor')
  await button('Research').click()
  await button('Research plugins').click()
  await button('Deep reasoning').click()
  await page.getByRole('checkbox', { name: 'Practice question' }).check()
  await button('Done').click()
  await page.getByRole('textbox', { name: 'Message your tutor' }).fill(topic)
  await button('Send message').click()
  await expect(page.getByText('Scheduling supports repeated practice.')).toBeVisible()
  await expect(page.getByRole('link', { name: /fsrs4anki/ })).toHaveAttribute('href', repo.url)
  await expect(page.getByText(/Unavailable on this search/)).toHaveText(/Crossref/)
  await expect(page.getByText(/gemma 4/i)).toHaveCount(0)
  await button('A Intervals').click()
  await expect(page.getByText('Correct.', { exact: true })).toBeVisible()
  expect(modes).toEqual(['Research', 'Quiz'])
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 840 })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      .toBe(true)
  }
  await button('Export session').click()
  const optIn = page.getByRole('checkbox', { name: 'Include this session' })
  await expect(optIn).not.toBeChecked()
  await optIn.check()
  const pending = page.waitForEvent('download')
  await button('Download study book').click()
  const file = await pending
  expect(file.suggestedFilename()).toBe('LearningHub-offline.html')
  const { readFile } = await import('node:fs/promises')
  const html = await readFile(await file.path(), 'utf8')
  expect(html).toContain(repo.url)
  expect(html).toContain('Scheduling supports repeated practice.')
  expect(html).not.toContain('<script')
})

test('stopping a slow research brief preserves the ranked links and the next draft', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const queries: string[] = []
  page.on('request', request => {
    if (request.url().endsWith('/api/studio/discover')) queries.push(request.postDataJSON().topic)
  })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await page.route('**/api/studio/session', route => route.fulfill({ json: { profile: 'device' } }))
  await page.route('**/api/studio/discover', route =>
    route.fulfill({
      json: {
        results: [
          {
            tool: 'wiki',
            title: 'Spaced repetition',
            url: 'https://en.wikipedia.org/wiki/Spaced_repetition',
            excerpt: 'Review at intervals.',
            detail: 'Example',
          },
        ],
        unavailable: [],
        unconfigured: [],
      },
    })
  )
  let release: () => void = () => {}
  const hold = new Promise<void>(resolve => {
    release = resolve
  })
  await page.route('**/api/studio/coach', async route => {
    await hold
    await route.abort().catch(() => {})
  })
  await page.goto('/ai-tutor')
  await button('Research').click()
  const input = page.getByRole('textbox', { name: 'Message your tutor' })
  await input.fill('spaced repetition')
  await button('Send message').click()
  try {
    const link = page.getByRole('link', { name: /Spaced repetition/ })
    await expect(link).toBeVisible()
    await expect(button('Stop')).toBeVisible()
    await input.fill('Next question')
    await button('Stop').click()
    await expect(link).toBeVisible()
    await expect(input).toHaveValue('Next question')
    await expect(button('Compare sources')).toBeEnabled()
    await expect(page.locator('.stream article')).toHaveCount(1)
    expect(queries).toEqual(['spaced repetition'])
  } finally {
    release()
  }
})
