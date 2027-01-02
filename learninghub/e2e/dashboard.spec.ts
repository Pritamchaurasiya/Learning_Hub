import { mockStudyPaths } from './study-fixture'
import { test, expect } from '@playwright/test'

test.describe('Dashboard Flow', () => {
  test.beforeEach(async ({ context, page }) => {
    await mockStudyPaths(page)
    await context.addInitScript(() => {
      window.localStorage.setItem('cookieConsent', 'accepted')
      window.localStorage.setItem('lh_location_permission_requested', 'true')
    })
    await context.clearCookies()

    await page.route('**/auth/me', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            user: {
              id: 'usr-1',
              username: 'Ada Lovelace',
              role: 'STUDENT',
              streak: 7,
              xp: 1500,
              level: 5,
            },
          },
        }),
      })
    })

    await page.route(
      url => url.pathname.includes('/notifications'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: { notifications: [], count: 0 },
          }),
        })
      }
    )

    await page.route(
      url => url.pathname.includes('/study/today'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              testsAttempted: 1,
              testsPassed: 1,
              dueCount: 1,
              resume: null,
              recentTests: [
                {
                  id: 'att-1',
                  title: 'Algorithms & Data Structures Assessment',
                  score: 92,
                  passed: true,
                },
              ],
            },
          }),
        })
      }
    )

    await page.route(
      url => url.pathname.includes('/user-analytics'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              summary: {
                totalTestsCompleted: 14,
                totalQuestionsAnswered: 248,
                overallAccuracy: 84.5,
                averageScore: 82.0,
                passRate: 88.0,
                totalStudyTimeMinutes: 340,
                currentStreak: 7,
                longestStreak: 12,
              },
            },
          }),
        })
      }
    )

    await page.route(
      url => url.pathname.includes('/analytics/'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: [],
          }),
        })
      }
    )

    await page.route(
      url => url.pathname.includes('/auth/login'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              user: {
                id: 'usr-1',
                username: 'Ada Lovelace',
                role: 'STUDENT',
                streak: 7,
                xp: 1500,
                level: 5,
              },
              tokens: { accessToken: 'mock-token' },
            },
          }),
        })
      }
    )

    await page.route(
      url => url.pathname.includes('/auth/logout') || url.pathname.includes('/auth/refresh'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: { tokens: { accessToken: 'mock-token' } },
          }),
        })
      }
    )
  })

  test('should display dashboard welcome, stats counters, and open AI test generator modal', async ({
    page,
  }) => {
    page.on('response', res => {
      if (res.status() >= 400) {
        console.log('HTTP ERROR:', res.status(), res.url())
      }
    })

    await page.goto('/auth')
    await page.locator('#auth-email').fill('student@learninghub.com')
    await page.locator('#auth-password').fill('Student@123!')
    await page.getByRole('button', { name: /sign in/i }).click()

    await expect(page).toHaveURL('/dashboard', { timeout: 15000 })

    // Verify welcome greeting
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('heading', { name: /Welcome back/i })).toBeVisible({
      timeout: 15000,
    })

    // Verify stats tiles (with timeout to allow skeleton to transition to loaded stats)
    await expect(page.getByText(/Assessments Taken/i).first()).toBeVisible({ timeout: 15000 })
    await expect(page.getByText(/Pass rate/i).first()).toBeVisible({ timeout: 15000 })

    await expect(page.getByRole('link', { name: 'Tutor chat' })).toHaveAttribute(
      'href',
      '/ai-tutor/chats'
    )
    await expect(
      page.getByRole('button', { name: 'Open Socratic Teaching Assistant' })
    ).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Start review' })).toHaveAttribute(
      'href',
      '/review'
    )
    await expect(page.getByRole('link', { name: /Algorithms & Data Structures/ })).toHaveAttribute(
      'href',
      '/tests-a?attempt=att-1'
    )

    // Verify AI Generator trigger button
    const generateBtn = page.getByRole('button', { name: /Generate.*AI/i })
    await expect(generateBtn).toBeVisible()

    // Trigger AI Modal
    await generateBtn.click()

    // Verify modal overlay appears
    await expect(page.getByText('AI Dynamic Test Generation')).toBeVisible()
  })

  test('practice suggestion stays accessible beside due review across viewport sizes', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
    await page.route('**/recommendations/next-test*', route =>
      route.fulfill({
        json: {
          status: 'success',
          data: [
            {
              testId: 'alg-1',
              testTitle: 'Patterns and progressions',
              mode: 'PRACTICE',
              questionCount: 10,
              matchingQuestionCount: 6,
              estimatedTime: 15,
              evidence: { topic: 'Algebra', correct: 1, attempts: 4 },
              reason: 'Practise Algebra. You answered 1 of 4 correctly.',
            },
          ],
        },
      })
    )
    await page.goto('/auth')
    await page.locator('#auth-email').fill('student@learninghub.com')
    await page.locator('#auth-password').fill('Student@123!')
    await page.getByRole('button', { name: /sign in/i }).click()
    const card = page.getByRole('region', { name: 'Practice suggestion' })
    await expect(card.getByText('Patterns and progressions')).toBeVisible({ timeout: 25000 })
    await expect(page.getByRole('link', { name: 'Start review' })).toHaveAttribute(
      'href',
      '/review'
    )
    await expect(card.getByRole('link', { name: 'Start practice' })).toHaveAttribute(
      'href',
      '/tests-a/alg-1'
    )
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await expect
        .poll(() =>
          card.evaluate(el => {
            const rect = el.getBoundingClientRect()
            const action = el.querySelector('a')?.getBoundingClientRect()
            return (
              rect.left >= 0 &&
              rect.right <= innerWidth + 1 &&
              el.scrollWidth <= el.clientWidth + 1 &&
              !!action &&
              action.height >= 44
            )
          })
        )
        .toBe(true)
    }
  })

  test('student checks a multi-select answer and keeps the original score', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    await page.addInitScript(() => {
      localStorage.setItem('cookieConsent', 'rejected')
      localStorage.setItem('lh_location_permission_requested', 'true')
    })
    await page.route('**/csrf-token', route =>
      route.fulfill({ json: { status: 'success', data: { csrfToken: 'local-browser-fixture' } } })
    )
    let sent
    await page.route('**/study/review*', route => {
      const req = route.request()
      if (req.method() === 'POST') {
        sent = req.postDataJSON()
        return route.fulfill({
          json: {
            status: 'success',
            data: {
              correct: true,
              answers: ['2', '3'],
              explanation: 'Both have exactly two factors.',
              dueAt: null,
            },
          },
        })
      }
      return route.fulfill({
        json: {
          status: 'success',
          data: [
            {
              id: 'answer',
              revision: 3,
              questionId: 'prime',
              text: 'Select the primes',
              type: 'MSQ',
              title: 'Numbers',
              options: ['2', '3', '4'].map(text => ({ id: text, text })),
            },
          ],
        },
      })
    })
    await page.goto('/auth')
    await page.locator('#auth-email').fill('student@learninghub.com')
    await page.locator('#auth-password').fill('Student@123!')
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.getByRole('link', { name: 'Start review' }).click()
    await expect(page.getByRole('button', { name: 'Check answer' })).toBeDisabled()
    await page.getByRole('checkbox', { name: '2' }).press('Space')
    await page.getByRole('checkbox', { name: '3' }).press('Space')
    await page.getByRole('button', { name: 'Check answer' }).click()
    await expect(page.getByText('Both have exactly two factors.')).toBeVisible()
    expect(sent).toEqual({ id: 'answer', revision: 3, questionId: 'prime', selected: ['2', '3'] })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
    await page.getByRole('button', { name: 'Finish review' }).click()
    await expect(page.getByRole('heading', { name: '1 of 1 correct' })).toBeVisible()
  })
})
