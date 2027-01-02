import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

// Only exercise writes with the disposable API used by CI.
const api = 'http://localhost:5000/api/v1'
test.skip(process.env.VITE_API_URL !== api, 'Requires the disposable local API')

test('repeat signup offers login and preserves the original student', async ({
  page,
  request,
  baseURL,
}) => {
  expect(baseURL).toBe('http://localhost:3000')
  const email = randomBytes(14).toString('hex') + '@example.invalid'
  const password = randomBytes(18).toString('hex') + 'Aa7!'
  const account = await request.post(api + '/auth/register', {
    headers: { 'x-session-id': randomUUID() },
    data: { email, password },
    maxRedirects: 0,
  })
  expect(account.status()).toBe(201)
  const original = (await account.json()).data.user.id

  // Playwright's request fixture uses a separate cookie jar from the browser.
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/auth?mode=signup')
  await page.locator('#auth-email').fill(email.toUpperCase())
  const otherPassword = randomBytes(18).toString('hex') + 'Bb9!'
  await page.locator('#auth-password').fill(otherPassword)
  await page.locator('#auth-confirm-password').fill(otherPassword)
  const conflict = page.waitForResponse(
    res => res.url() === api + '/auth/register' && res.request().method() === 'POST'
  )
  await page.locator('form button[type=submit]').click()
  expect((await conflict).status()).toBe(409)
  await expect(page).toHaveURL('/auth?mode=login')
  await expect(page.getByText(/You may already have an account/)).toBeVisible()
  await expect(page.locator('#auth-email')).toHaveValue(email)
  const currentPassword = page.locator('input[autocomplete=current-password]')
  await expect(currentPassword).toHaveValue('')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await page.context().cookies()).some(cookie => cookie.name === 'access_token')).toBe(
    false
  )
  await currentPassword.fill(password)
  const login = page.waitForResponse(
    res => res.url() === api + '/auth/login' && res.request().method() === 'POST'
  )
  await page.locator('form button[type=submit]').click()
  const response = await login
  expect(response.status()).toBe(200)
  expect((await response.json()).data.user.id).toBe(original)
  await expect(page).toHaveURL('/dashboard', { timeout: 15_000 })
})

test('student session and responsive pages with PostgreSQL', async ({ page, request, baseURL }) => {
  test.setTimeout(160_000)
  expect(baseURL).toBe('http://localhost:3000')
  const headers: Record<string, string> = { 'x-session-id': randomUUID() }
  const csrf = await request.get(api + '/csrf-token', { headers, maxRedirects: 0 })
  expect(csrf.ok()).toBeTruthy()
  headers['x-csrf-token'] = (await csrf.json()).data.csrfToken
  const username = 'qa_' + randomBytes(6).toString('hex')
  const email = username + '@example.invalid'
  const password = randomBytes(24).toString('base64url') + 'aA1!'
  const account = await request.post(api + '/auth/register', {
    headers,
    data: { username, email, password },
    maxRedirects: 0,
  })
  expect(account.ok(), `Student registration returned HTTP ${account.status()}`).toBeTruthy()
  const paths = await request.get(api + '/study/paths', { headers })
  const target = (await paths.json()).data.find((row: { slug: string }) => row.slug === 'bca')
  const saved = await request.put(api + '/auth/preferences', {
    headers,
    data: { examId: target.id, countryId: target.countryId, subjectIds: [] },
    maxRedirects: 0,
  })
  expect(saved.ok()).toBeTruthy()

  const failures = new Set<string>()
  page.on('pageerror', error => failures.add(error.message))
  page.on('response', res => {
    const url = new URL(res.url())
    if (
      res.status() >= 400 &&
      url.origin === 'http://localhost:5000' &&
      !['/api/v1/auth/me', '/api/v1/auth/refresh'].includes(url.pathname)
    ) {
      failures.add(`${res.status()} ${url.pathname}`)
    }
  })
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/auth')
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  const login = page.waitForResponse(
    res => res.url() === api + '/auth/login' && res.request().method() === 'POST'
  )
  await page.getByRole('button', { name: /sign in/i }).click()
  expect((await login).ok()).toBeTruthy()
  await expect(page).toHaveURL('/dashboard', { timeout: 15_000 })

  for (const path of [
    '/dashboard',
    '/library',
    '/tests-a',
    '/practice',
    '/problems',
    '/profile',
    '/contest',
    '/planner',
    '/bookmarks',
    '/updates',
    '/leaderboard',
    '/settings',
    '/search',
    '/ai-tutor',
  ]) {
    await test.step(path, async () => {
      if (path !== '/dashboard') await page.goto(path, { waitUntil: 'domcontentloaded' })
      const title = page.getByRole('heading').first()
      await expect.soft(title, path).toBeVisible({ timeout: 6_000 })
      await expect.soft(page, path).not.toHaveURL(/\/auth\b/)
      await expect
        .soft(
          page.getByText(/something went wrong|unexpected application error|page not found/i),
          path
        )
        .toHaveCount(0)
      if (path === '/settings') {
        const subject = page.getByRole('button', { name: target.subjects[0].name, exact: true })
        await expect(subject).toBeVisible()
        await subject.click()
        const update = page.waitForResponse(
          res => res.url() === api + '/auth/preferences' && res.request().method() === 'PUT'
        )
        await page.getByRole('button', { name: 'Save Study Target' }).click()
        expect((await (await update).json()).data.subjectIds).toContain(target.subjects[0].id)
        const restored = page.waitForResponse(
          res => res.url() === api + '/auth/preferences' && res.request().method() === 'GET'
        )
        await page.reload({ waitUntil: 'domcontentloaded' })
        expect((await (await restored).json()).data.subjectIds).toContain(target.subjects[0].id)
        await expect(subject).toHaveAttribute('aria-pressed', 'true')
      }
      for (const width of [360, 768, 1280]) {
        await page.setViewportSize({ width, height: 840 })
        await expect
          .configure({ soft: true })
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
            message: `${path} at ${width}px`,
            timeout: 1800,
          })
          .toBeLessThanOrEqual(width + 1)
      }
    })
  }
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/courses')
  await expect(
    page.getByRole('region', { name: 'Courses' }).getByRole('link').first()
  ).toBeVisible()
  await page.goto('/ebook/ebook-distributed-systems/ch-dist-2')
  const tools = page.getByRole('group', { name: 'Reading tools' })
  await expect(tools.getByRole('button')).toHaveCount(6)
  await expect(page.getByText('Place saved')).toBeVisible()
  for (const width of [320, 360, 768, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    await expect
      .poll(() =>
        tools.getByRole('button').evaluateAll(buttons =>
          buttons.every(button => {
            const rect = button.getBoundingClientRect()
            return rect.left >= 0 && rect.right <= innerWidth + 1 && rect.height >= 44
          })
        )
      )
      .toBe(true)
    await expect
      .poll(() =>
        page.locator('#main-content').evaluate(main => main.scrollWidth - main.clientWidth)
      )
      .toBeLessThanOrEqual(1)
  }
  await page.setViewportSize({ width: 320, height: 720 })
  await tools.getByRole('button', { name: /AI Study Tools/ }).click()
  await page.getByRole('button', { name: 'Glossary' }).click()
  await expect(page.getByRole('dialog').getByText('Candidate', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Quiz', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('radio').first()).toBeVisible()
  await page.getByRole('button', { name: 'Close modal' }).click()
  await page.goto('/ebook/ebook-distributed-systems', { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { name: 'Chapter 2: Raft Consensus' })).toBeVisible()
  await test.step('search and reopen a reading position on a narrow screen', async () => {
    await page.getByRole('button', { name: 'Search book' }).click()
    await page.getByRole('searchbox', { name: 'Search passages' }).fill('heartbeat')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /heartbeat/ })
      .first()
      .click()
    await expect(page.locator('[data-found]')).toContainText('Candidate')
    const main = page.locator('#main-content')
    await expect.poll(() => main.evaluate(el => el.scrollTop)).toBeGreaterThan(100)
    const position = await main.evaluate(el => el.scrollTop)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('heading', { name: 'Chapter 2: Raft Consensus' })).toBeVisible()
    await expect
      .poll(() => main.evaluate((el, y) => Math.abs(el.scrollTop - y), position))
      .toBeLessThan(35)
    await page.getByRole('button', { name: 'Search book' }).click()
    await page.getByRole('searchbox', { name: 'Search passages' }).fill('latency')
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /latency/i })
      .first()
      .click()
    await expect(page).toHaveURL(/ch-dist-1$/)
    await expect(page.locator('[data-found]')).toContainText(/latency/i)
  })
  const lessons = await request.get(api + '/study/lessons?examId=' + target.id, { headers })
  const item = (await lessons.json()).data[0]
  await page.goto('/course/' + item.practiceId)
  await expect(page.getByRole('button', { name: 'Enroll and start practice' })).toBeVisible()
  await page.getByRole('link', { name: 'Read lesson', exact: true }).click()
  const editor = page.getByLabel('My private notes')
  await editor.fill('Recall the first step')
  await page.getByRole('button', { name: 'Save notes', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Save notes', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Mark as read' }).click()
  await expect(page.getByRole('button', { name: 'Mark as unread' })).toBeVisible()
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(editor).toHaveValue('Recall the first step')
  await expect(page.getByRole('button', { name: 'Mark as unread' })).toBeVisible()
  expect([...failures]).toEqual([])
  await test.step('two tabs keep a single attempt and review competing answers', async () => {
    const testId = 'course-dsa-mastery-401'
    const root = api + '/tests/' + testId
    const route = '/tests-a/' + testId
    const started = page.waitForResponse(
      r => r.url() === root + '/start' && r.request().method() === 'POST'
    )
    await page.goto(route)
    const { attempt_id: attemptId } = (await (await started).json()).data
    const choice = page.getByRole('button', { name: 'O(log N)' })
    await expect(choice).toBeVisible()
    const other = await page.context().newPage()
    await other.setViewportSize({ width: 320, height: 720 })
    const opened = other.waitForResponse(
      r => r.url() === root + '/start' && r.request().method() === 'POST'
    )
    await other.goto(route)
    expect((await (await opened).json()).data.attempt_id).toBe(attemptId)
    await expect(other.getByRole('button', { name: 'O(N)' })).toBeVisible()
    const saved = page.waitForResponse(
      r => r.url() === root + '/autosave' && r.request().method() === 'POST'
    )
    await choice.click()
    expect((await saved).ok()).toBeTruthy()
    await other.getByRole('button', { name: 'O(N)' }).click()
    const review = other.getByRole('dialog', { name: /Which answer/ })
    await expect(review).toBeVisible()
    await expect(review.getByRole('button', { name: /Use saved answer/ })).toContainText('O(log N)')
    const updated = other.waitForResponse(r => r.url() === root + '/autosave' && r.status() === 200)
    await review.getByRole('button', { name: /Keep my answer/ }).click()
    expect((await (await updated).json()).data.draft_revision).toBe(2)
    await other.getByTestId('header-submit-btn').click()
    const submitted = other.waitForResponse(
      r => r.url() === root + '/submit' && r.request().method() === 'POST'
    )
    await other.getByRole('button', { name: 'Confirm Submit', exact: true }).click()
    expect((await submitted).ok()).toBeTruthy()
    await other.close()
    const resumes: string[] = []
    page.on('request', req => {
      if (req.method() === 'POST' && req.url() === root + '/start')
        resumes.push(req.postDataJSON()?.resume_attempt_id)
    })
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page).toHaveURL('/tests-a?attempt=' + attemptId)
    await expect(
      page.getByRole('heading', { name: 'Data structures and distributed systems' }).first()
    ).toBeVisible()
    expect(resumes).toEqual([attemptId])
    // A stale Resume bookmark must show the original result, never spend an attempt.
    await page.goto(route + '?resume=' + attemptId)
    await expect(page).toHaveURL('/tests-a?attempt=' + attemptId)
    expect(resumes).toEqual([attemptId, attemptId])
    const history = await request.get(root + '/attempts', { headers })
    expect(history.ok()).toBeTruthy()
    const data = (await history.json()).data
    expect(data.results.map((item: { id: string }) => item.id)).toEqual([attemptId])
  })
})
