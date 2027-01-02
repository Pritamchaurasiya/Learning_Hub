import { test, expect } from '@playwright/test'

test('guest can finish, review, resume and reset a practice set on mobile without an API', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route('**/api/**', route =>
    route.fulfill({ status: 503, json: { code: 'BACKEND_NOT_CONFIGURED' } })
  )
  await page.goto('/')
  await page.getByRole('button', { name: 'Start Free Practice', exact: true }).click()
  await expect(page).toHaveURL(/\/practice$/)
  await page.getByRole('button', { name: '3 m/s', exact: true }).click()
  await expect(page.getByText('The correct answer is 12 m/s.')).toBeVisible()
  await page.getByRole('button', { name: 'Next question' }).click()
  await page.reload()
  await expect(page.getByText('Question 2 of 5')).toBeVisible()
  for (const answer of ['7', '12', 'Chloroplast', '1/2']) {
    await page.getByRole('button', { name: answer, exact: true }).click()
    await expect(page.getByText('Correct!', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByRole('button', { name: /Next question|See results/ }).click()
  }
  await expect(page.getByRole('heading', { name: 'You scored 4 out of 5' })).toBeVisible()
  await page.getByText('Physics · Motion · Incorrect').click()
  await expect(page.getByText(/You chose 3 m\/s/)).toBeVisible()
  await page.getByRole('button', { name: 'Retry missed questions' }).click()
  await expect(page.getByText('Question 1 of 1')).toBeVisible()
  await page.getByRole('button', { name: '12 m/s', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: 'See results' }).click()
  await expect(page.getByRole('heading', { name: 'You scored 1 out of 1' })).toBeVisible()
  await page.getByRole('button', { name: 'Original results' }).click()
  await expect(page.getByRole('heading', { name: 'You scored 4 out of 5' })).toBeVisible()
  await page.getByRole('link', { name: 'Software engineering' }).click()
  await expect(page.getByText('Question 1 of 5')).toBeVisible()
  await page.getByRole('button', { name: 'Binary search', exact: true }).click()
  await page.getByRole('link', { name: 'Competitive STEM' }).click()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Question 1 of 5')).toBeVisible()
  await expect(page.getByRole('button', { name: '12 m/s', exact: true })).toBeEnabled()
})

test('engineering practice starts from the selected track even if saved data is invalid', async ({
  page,
}) => {
  await page.goto('/')
  await page.evaluate(() =>
    localStorage.setItem('lh-quick-practice-v1-engineering', '{"index":99,"answers":[-1]}')
  )
  await page.getByRole('button', { name: /Software Engineering Track/ }).click()
  await page.getByRole('button', { name: 'Start Free Practice', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Which search algorithm/ })).toBeVisible()
  await expect(page.getByText('Question 1 of 5')).toBeVisible()
})
