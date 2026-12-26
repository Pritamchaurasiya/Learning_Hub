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

test('lesson search combines with the active filter without another request', async ({ page }) => {
  let requests = 0
  await page.route('**/study/catalog', route => {
    requests++
    return route.fulfill({
      json: {
        status: 'success',
        data: [
          { name: 'BCA', slug: 'bca', lesson: { id: 'p1', title: 'CPU pipelines' } },
          { name: 'JEE Main', slug: 'jee-main', lesson: { id: 'p2', title: 'Motion on a slope' } },
        ],
      },
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Explore lessons' }).click()
  await expect(page.getByText('CPU pipelines')).toBeVisible()
  const previous = requests
  await page.getByRole('searchbox').fill('PIPE  bca')
  await expect(page.getByText('CPU pipelines')).toBeVisible()
  await expect(page.getByText('Motion on a slope')).toBeHidden()
  await page.getByRole('button', { name: 'Exam & skills' }).click()
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(page.getByText('Motion on a slope')).toBeVisible()
  expect(requests).toBe(previous)
})

test('two sum supports different targets and clears the previous answer', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /Software Engineering Track/ }).click()
  const target = page.getByRole('combobox', { name: 'Target' })
  await target.selectOption('26')
  await page.getByRole('button', { name: 'Run example' }).click()
  await expect(page.getByText('Result [2, 3]')).toBeVisible()
  await target.selectOption('10')
  await expect(page.getByText('Result [2, 3]')).toBeHidden()
  await page.getByRole('button', { name: 'Run example' }).click()
  await expect(page.getByText(/No matching pair/)).toBeVisible()
})
