import { expect, test, type Page } from '@playwright/test'
import { randomBytes } from 'node:crypto'

// Uses a fresh local database, a separate rate-limit budget and a virtual device.
test.skip(process.env.PASSKEY_E2E !== '1', 'Requires the isolated local API')
async function device(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
}

test('enroll, sign in without a password, reject replay, remove and use password', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(150_000)
  page.setDefaultTimeout(18000)
  expect(baseURL).toBe('http://localhost:3000')
  await device(page)
  await page.setViewportSize({ width: 360, height: 800 })
  const email = randomBytes(12).toString('hex') + '@example.invalid'
  const password = randomBytes(22).toString('hex') + 'Zc7!'
  await page.goto('/auth?mode=signup')
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  await page.locator('#auth-confirm-password').fill(password)
  await page.locator('form button[type=submit]').click()
  await expect(page).toHaveURL(/dashboard/, { timeout: 30000 })
  const settings = async (action: string) => {
    await page.goto('/settings', { waitUntil: 'domcontentloaded' })
    const card = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Passkey', exact: true }) })
      .last()
    await card.locator('input[name=currentPassword]').fill(password)
    await card.getByRole('button', { name: action }).click()
  }
  await settings('Create passkey')
  await expect(page.getByText('Passkey enabled', { exact: true })).toBeVisible({ timeout: 15000 })
  async function signOut() {
    await context.clearCookies()
    await page.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('lh_location_permission_requested', 'true')
      localStorage.setItem('cookieConsent', 'accepted')
    })
    await page.goto('/auth')
  }
  await signOut()
  const response = page.waitForResponse(
    r => r.url().endsWith('/passkeys/login') && r.request().method() === 'POST'
  )
  await page.getByRole('button', { name: 'Continue with a passkey' }).click()
  const assertion = await response
  expect(assertion.ok()).toBeTruthy()
  expect((await assertion.json()).data.user.email).toBe(email)
  await expect(page).toHaveURL(/dashboard/)
  const replay = await context.request.fetch(assertion.request(), { maxRedirects: 0 })
  expect(replay.status()).toBe(403)
  await settings('Remove passkey')
  await expect(page.getByText('No passkey connected', { exact: true })).toBeVisible()
  await signOut()
  await page.getByRole('button', { name: 'Continue with a passkey' }).click()
  await expect(page.getByText(/Passkey sign-in didn’t finish/)).toBeVisible({ timeout: 15000 })
  await page.locator('#auth-email').fill(email)
  await page.locator('#auth-password').fill(password)
  await page.locator('form button[type=submit]').click()
  await expect(page).toHaveURL(/dashboard/)
})

test('create an account with a passkey, then use the key and backup password separately', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(120_000)
  expect(baseURL).toBe('http://localhost:3000')
  await device(page)
  await page.setViewportSize({ width: 320, height: 700 })
  const email = randomBytes(12).toString('hex') + '@example.invalid'
  await page.goto('/auth?mode=signup')
  await page.locator('#auth-email').fill(email)
  const alternative = page.getByRole('button', { name: 'Continue with a passkey' })
  await alternative.click()
  await expect(page.locator('#auth-confirm-password')).toHaveCount(0)
  await expect(page.locator('#auth-email')).toHaveValue(email)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Use a password instead' }).click()
  await expect(page.locator('#auth-password')).toHaveValue('')
  await alternative.click()
  const backup = await page.getByLabel('Backup password', { exact: true }).inputValue()
  const created = page.waitForResponse(
    r => r.url().endsWith('/passkeys/register') && r.request().method() === 'POST'
  )
  await page.getByRole('button', { name: 'Create with passkey' }).click()
  const registration = await created
  expect(registration.status()).toBe(201)
  const { data } = await registration.json()
  expect(data.user).toMatchObject({ email, emailVerified: false, role: 'STUDENT' })
  expect(Object.keys(data)).toEqual(['user'])
  await expect(page).toHaveURL(/dashboard/, { timeout: 20000 })
  const api = new URL(registration.url()).origin + '/api/v1'
  const logout = async () => {
    const headers = {
      'X-Session-ID': await page.evaluate(() => localStorage.getItem('sessionId') || ''),
    }
    const profile = await context.request.get(api + '/auth/me', { headers })
    const account = (await profile.json()).data
    expect((account.user ?? account).id).toBe(data.user.id)
    const csrf = await context.request.get(api + '/csrf-token', { headers })
    const result = await context.request.post(api + '/auth/logout', {
      headers: { ...headers, 'X-CSRF-Token': (await csrf.json()).data.csrfToken },
      data: {},
    })
    expect(result.ok()).toBeTruthy()
    await page.evaluate(() => localStorage.clear())
    await page.goto('/auth')
    await expect(page.locator('#auth-email')).toBeVisible()
  }
  await logout()
  await alternative.click()
  await expect(page).toHaveURL(/dashboard/, { timeout: 20000 })
  await logout()
  await page.locator('#auth-email').fill(email.toUpperCase())
  await page.locator('#auth-password').fill(backup)
  await page.locator('form button[type=submit]').click()
  await expect(page).toHaveURL(/dashboard/, { timeout: 20000 })
  await logout()
})
