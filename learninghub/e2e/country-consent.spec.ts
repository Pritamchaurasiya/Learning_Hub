import { test, expect } from '@playwright/test'

test.describe('Country personalization consent', () => {
  test('a guest can choose a country without sending account preferences', async ({ page }) => {
    let lookups = 0
    let writes = 0
    await page.route('**/exam-content/countries*', async route => {
      lookups++
      await route.fulfill({
        json: { status: 'success', data: [{ id: 'country-in', name: 'India', code: 'IN' }] },
      })
    })
    await page.route('**/auth/preferences*', async route => {
      writes++
      await route.fulfill({ json: {} })
    })
    await page.goto('/')
    const menu = page.getByRole('button', { name: 'Open Menu' })
    const open = async () => {
      if (await menu.isVisible()) await menu.click()
      await page.getByRole('button', { name: 'Personalize exams' }).click()
    }
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(lookups).toBe(0)
    await open()
    await expect(page.getByRole('button', { name: 'Close dialog' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: 'Personalize Your Exams' })).toBeHidden()
    await open()
    await page.getByRole('button', { name: 'Choose Country Manually' }).click()
    const selector = page.getByRole('dialog', { name: 'Select Your Country' })
    await selector.getByRole('searchbox').fill('xyz')
    await expect(selector.getByText(/No countries match/)).toBeVisible()
    await selector.getByRole('button', { name: 'Close' }).focus()
    await page.keyboard.press('Shift+Tab')
    await expect(selector.getByRole('button', { name: /Global/ })).toBeFocused()
    await selector.getByRole('searchbox').fill('Ind')
    await selector.getByRole('button', { name: /India/ }).click()
    await expect(selector).toBeHidden()
    expect(
      await page.evaluate(
        () => JSON.parse(localStorage.getItem('lh_active_learning_context')!).state.countryId
      )
    ).toBe('country-in')
    expect(writes).toBe(0)
  })

  test('first-time visitor can skip location detection and keep using the app', async ({
    browser,
  }) => {
    // This test intentionally starts with empty storage to cover the first-visit flow.
    const context = await browser.newContext({
      storageState: {
        cookies: [],
        origins: [],
      },
    })

    try {
      await context.addInitScript(() => {
        window.localStorage.setItem('cookieConsent', 'accepted')
      })

      const page = await context.newPage()

      // Keep this test independent of live country/geo services.
      await page.route('**/exam-content/countries*', async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: [{ id: 'country-in', name: 'India', code: 'IN' }],
          }),
        })
      })

      await page.route('**/geo/detect*', async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              countryCode: 'IN',
              countryName: 'India',
              method: 'locale',
            },
          }),
        })
      })

      await page.goto(process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000')

      const consentDialog = page.getByRole('dialog', { name: 'Personalize Your Exams' })
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(consentDialog).toBeHidden()
      const menu = page.getByRole('button', { name: 'Open Menu' })
      if (await menu.isVisible()) await menu.click()
      await page.getByRole('button', { name: 'Personalize exams' }).click()
      await expect(consentDialog).toBeVisible({ timeout: 15000 })

      await page.getByRole('button', { name: /Skip for now/i }).click()

      await expect(consentDialog).toBeHidden()
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('lh_location_permission_requested')))
        .toBe('true')
    } finally {
      await context.close()
    }
  })
})
