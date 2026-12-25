import { expect, test } from '@playwright/test'

test('mobile recovery accepts a saved key without first-visit overlays', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.addInitScript(() => localStorage.removeItem('cookieConsent'))
  const key = 'abcd'.repeat(8)
  const newPassword = 'Example!47x'
  await page.route('**/auth/reset-password', async route => {
    expect(route.request().postDataJSON()).toEqual({ token: key, newPassword })
    await route.fulfill({ json: { status: 'success', data: null } })
  })
  await page.goto('/auth')
  await page.getByText('Forgot password?', { exact: true }).click()
  await page.getByLabel('Recovery key').fill(Array(8).fill('abcd').join('-'))
  await page.getByLabel('New password', { exact: true }).fill(newPassword)
  await page.getByLabel('Confirm new password').fill(newPassword)
  await expect(page.getByRole('button', { name: 'Reset password' })).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Reset password' }).click()
  await expect(page.getByText(/Password updated/)).toBeVisible()
  await page.getByText('Back to sign in').click()
  await expect(page.locator('#auth-email')).toBeVisible()
})
