import { expect, test } from '@playwright/test'

test.describe('LearningHub Next Level UX, Showcase, Motion & Security E2E', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('lh_location_permission_requested', 'true')
      localStorage.setItem('cookieConsent', 'rejected')
    })
  })

  test('landing showcase mini-labs and 12s reel load cleanly with zero horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await page.waitForFunction(
      () =>
        getComputedStyle(document.documentElement)
          .getPropertyValue('--learninghub-styles')
          .trim() === 'ready'
    )

    // Hero & ProductShowcase tabs
    await expect(page.getByRole('heading', { name: 'See how LearningHub works' })).toBeVisible()
    const tabs = page.getByRole('tablist', { name: 'Workflow chapters' }).getByRole('tab')
    await expect(tabs).toHaveCount(4)

    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')

    await tabs.nth(2).click()
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true')

    // Switch to 12s H.264 showcase reel tab
    await page.getByRole('button', { name: /Watch 12s Reel/i }).click()
    await expect(page.locator('video source[src="/showcase/learninghub-showcase.mp4"]')).toBeAttached()

    // Check overflow across key breakpoints
    for (const width of [1920, 1440, 1024, 375, 320]) {
      await page.setViewportSize({ width, height: 820 })
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      )
      expect(overflows, `Overflow detected at ${width}px`).toBe(false)
    }
  })

  test('free practice studio remains interactive and responsive on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/practice?track=engineering')
    await expect(page.getByRole('button', { name: 'Binary search', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Binary search', exact: true }).click()
    await expect(page.getByText('Correct!', { exact: true })).toBeVisible()
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    )
    expect(overflows).toBe(false)
  })
})
