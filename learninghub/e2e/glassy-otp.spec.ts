import { expect, test } from '@playwright/test'

test.describe('Glassy OTP Animation Page (/glassy-otp)', () => {
  test('renders Glassy OTP hero, completes auto-reel, verifies 8-box orbit & Backspace keyboard flow, and fits mobile cleanly', async ({
    page,
  }) => {
    const consoleErrors: string[] = []
    const pageErrors: string[] = []
    page.on('pageerror', err => pageErrors.push(err.message))
    page.on('console', msg => {
      if (msg.type() === 'error') {
        const text = msg.text()
        if (
          !text.includes('5000') &&
          !text.includes('ERR_CONNECTION_REFUSED') &&
          !text.includes('502 (Bad Gateway)')
        ) {
          consoleErrors.push(text)
        }
      }
    })

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/glassy-otp')

    // 1. Verify top heading colors, card width 420px, editor, and unobstructed showcase (no modals)
    await expect(page.getByRole('heading', { name: /Glassy Otp Animation/i })).toBeVisible()
    await expect(page.getByText('Animation', { exact: true })).toHaveCSS(
      'color',
      'rgb(255, 122, 0)'
    )
    await expect(page.getByText('Personalize Your Exams')).toHaveCount(0)
    await expect(page.getByText('Cookie Preferences')).toHaveCount(0)

    const card = page.getByTestId('glassy-otp-card')
    await expect(card).toBeVisible()
    await expect(card).toHaveCSS('width', '420px')

    await expect(page.getByText('dashboard.tsx')).toBeVisible()
    await expect(page.getByTestId('otp-countdown-value')).toBeVisible()

    // 2. Auto-reel sequence completes smoothly to Verified Successfully with 5 6 5 6
    await expect(card).toHaveAttribute('data-stage', 'success', { timeout: 10000 })
    await expect(page.getByRole('heading', { name: /Verified Successfully/i })).toBeVisible()
    await expect(
      page.getByText('Your security verification code has been confirmed.')
    ).toBeVisible()
    await expect(page.getByRole('button', { name: /Verified & Secured/i })).toBeVisible()
    await expect(page.getByTestId('editor-live-state')).toHaveText('state: success')

    // 3. Switch to deterministic manual interactive mode via Clear & Type
    await page.getByRole('button', { name: /Clear & Type/i }).click()
    await expect(card).toHaveAttribute('data-stage', 'idle')
    await expect(page.getByTestId('editor-live-state')).toHaveText('state: idle')

    const box1 = page.getByLabel('OTP digit 1')
    const box2 = page.getByLabel('OTP digit 2')
    await expect(box1).toBeFocused()

    await page.keyboard.type('49')
    await expect(box1).toHaveValue('4')
    await expect(box2).toHaveValue('9')

    // Backspace clears box 2 when box 3 is empty and moves focus back to box 2
    await page.keyboard.press('Backspace')
    await expect(box2).toHaveValue('')
    await expect(box2).toBeFocused()

    // Completing remaining 3 digits triggers Verifying with 8 orbiting boxes -> Success
    const box3 = page.getByLabel('OTP digit 3')
    const box4 = page.getByLabel('OTP digit 4')
    await box2.fill('3')
    await box3.fill('2')
    await box4.fill('1')

    await expect(card).toHaveAttribute('data-stage', 'verifying', { timeout: 4000 })
    await expect(page.getByRole('button', { name: /Verifying Code/i })).toBeVisible()
    await expect(page.getByTestId('otp-orbit-box')).toHaveCount(8)
    await expect(page.getByTestId('editor-live-state')).toHaveText('state: verifying')

    await expect(card).toHaveAttribute('data-stage', 'success', { timeout: 6000 })
    await expect(page.getByRole('button', { name: /Verified & Secured/i })).toBeVisible()

    // 4. Verify Replay Reel resets countdown near 00:39 and restarts
    await page.getByRole('button', { name: /Replay Reel/i }).click()
    const timerAfterReset = await page.getByTestId('otp-countdown-value').textContent()
    expect(Number((timerAfterReset || '00:00').split(':')[1])).toBeGreaterThanOrEqual(35)

    // 5. Verify mobile viewport fits cleanly without horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 })
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflowX).toBeLessThanOrEqual(1)
    expect(pageErrors).toEqual([])
    expect(consoleErrors).toEqual([])
  })
})
