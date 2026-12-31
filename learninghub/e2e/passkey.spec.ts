import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'

// Uses a fresh local database, a separate rate-limit budget and a virtual device.
test.skip(process.env.PASSKEY_E2E !== '1', 'Requires the isolated local API')
test('enroll, sign in without a password, reject replay, remove and use password', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(150_000)
  page.setDefaultTimeout(18000)
  expect(baseURL).toBe('http://localhost:3000')
  const cdp = await context.newCDPSession(page)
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
