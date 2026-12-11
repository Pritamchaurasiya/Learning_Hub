import { expect, test } from '@playwright/test'

for (const [width, height] of [
  [320, 568],
  [768, 1024],
  [844, 390],
  [1440, 900],
]) {
  test(`landing controls fit and work at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width
    )

    const toggle = page.getByRole('button', { name: 'Open Menu' })
    if (width < 1280) {
      await toggle.click()
      const nav = page.getByRole('navigation', { name: 'Mobile navigation' })
      await expect(nav.getByRole('button', { name: 'Start Free Practice' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(nav).toBeHidden()
      await expect(toggle).toBeFocused()
    } else {
      await expect(page.getByRole('navigation', { name: 'Main Navigation' })).toBeVisible()
      await expect(toggle).toBeHidden()
    }

    await page.keyboard.press('?')
    const guide = page.getByRole('dialog', { name: 'Keyboard Shortcuts' })
    await expect(guide.getByRole('button', { name: 'Close shortcuts' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(guide).toBeHidden()

    await expect(page.getByText(/A uniform solid sphere/)).toBeVisible()
    await page.getByRole('button', { name: /Software Engineering Track/ }).click()
    await page.getByRole('button', { name: 'Run example' }).click()
    await expect(page.getByText('Result [0, 1]')).toBeVisible()
  })
}
