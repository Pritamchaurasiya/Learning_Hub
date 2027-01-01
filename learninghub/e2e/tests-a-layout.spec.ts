import { mockStudyPaths } from './study-fixture'
import { test, expect, type Page } from '@playwright/test'

/**
 * Layout regressions on the test screens: horizontal overflow, squeezed option radios,
 * truncated palette legend and undersized touch targets. Every API call is mocked.
 */

const card = {
  id: 'test-1',
  title: 'Operating Systems and Computer Networks Combined Revision Test',
  description: 'Timed practice across core topics with explanations after submission.',
  category: 'DSA',
  difficulty: 'medium',
  mode: 'mock',
  time_limit_minutes: 10,
  question_count: 2,
  questionsCount: 2,
  total_marks: 20,
  passing_score: 60,
  attempt_count: 1284,
}

const questions = [
  {
    id: 'q1',
    text: 'Given an array of n integers, which approach finds the k-th largest element in average linear time without fully sorting it?',
    question_type: 'mcq',
    marks: 10,
    options: [
      { id: 'o1', text: 'Quickselect with a random pivot', order: 1 },
      {
        id: 'o2',
        text: 'AnExtremelyLongUnbrokenIdentifierThatForcesTheAnswerTextToWrapAcrossSeveralLines_onNarrowScreens',
        order: 2,
      },
    ],
  },
  {
    id: 'q2',
    text: 'Capital of France?',
    question_type: 'mcq',
    marks: 10,
    options: [
      { id: 'o3', text: 'London', order: 1 },
      { id: 'o4', text: 'Paris', order: 2 },
    ],
  },
]

const history = [1, 2, 3].map(i => ({
  id: `r${i}`,
  test_id: `test-${i}`,
  test_title: 'Full Length Mock: Data Structures and Algorithms Grand Test',
  score: 14,
  total_marks: 20,
  percentage: 70,
  passed: true,
  status: 'completed',
  submitted_at: '2026-12-20T10:00:00Z',
  time_taken_seconds: 321,
  mode: 'mock',
}))

function dataFor(path: string): unknown {
  if (path.endsWith('/auth/me')) {
    return { user: { id: 'user-1', username: 'TestUser', role: 'STUDENT' } }
  }
  if (path.includes('/notifications')) return { notifications: [], count: 0 }
  if (path.endsWith('/tests')) return { results: [card] }
  if (path.includes('/tests/attempts')) return history
  if (path.endsWith('/start')) return { attempt_id: 'attempt-1', time_limit: 10, questions }
  if (path.endsWith('/autosave')) return { saved: true }
  return []
}

async function mockApi(page: Page) {
  // Registered first so the more specific study-path mock below takes precedence.
  await page.route('**/api/v1/**', route =>
    route.fulfill({
      json: {
        status: 'success',
        success: true,
        data: dataFor(new URL(route.request().url()).pathname),
      },
    })
  )
  await mockStudyPaths(page)
}

const horizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const undersizedButtons = (page: Page) =>
  page.locator('button:visible').evaluateAll(buttons =>
    buttons
      .map(button => {
        const { width, height } = button.getBoundingClientRect()
        const name = (button.getAttribute('aria-label') || button.textContent || '').trim()
        return { name, width: Math.round(width), height: Math.round(height) }
      })
      // 24px is the WCAG 2.2 AA minimum target size.
      .filter(({ width, height }) => width > 1 && height > 1 && (width < 24 || height < 24))
  )

async function startExam(page: Page) {
  await page.goto('/tests-a')
  await page.getByRole('button', { name: 'Start Test' }).first().click()
  await expect(page.getByText('k-th largest element')).toBeVisible()
}

test.describe('Tests A+ layout', () => {
  test.beforeEach(async ({ context, page }) => {
    await context.addInitScript(() => {
      window.localStorage.setItem('cookieConsent', 'accepted')
      window.localStorage.setItem(
        'learninghub-storage',
        JSON.stringify({
          state: {
            auth: {
              isAuthenticated: true,
              user: { id: 'user-1', username: 'TestUser', role: 'STUDENT' },
            },
          },
          version: 0,
        })
      )
    })
    await mockApi(page)
  })

  for (const width of [320, 390, 768, 1366]) {
    test(`catalog, history and exam do not overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })

      await page.goto('/tests-a')
      await expect(page.getByText(card.title).first()).toBeVisible()
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)

      await page.goto('/tests-a-history')
      await expect(page.getByText(history[0].test_title).first()).toBeVisible()
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
      expect(await undersizedButtons(page)).toEqual([])

      await startExam(page)
      expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
      expect(await undersizedButtons(page)).toEqual([])
    })
  }

  test('option radios stay round when the answer text wraps', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 })
    await startExam(page)

    for (const index of [0, 1]) {
      const radio = page
        .getByTestId(`option-badge-${index}`)
        .locator('xpath=preceding-sibling::div[1]')
      const box = await radio.boundingBox()
      expect(box?.width).toBeCloseTo(box?.height ?? 0, 0)
    }
  })

  test('question palette legend is not truncated on desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 800 })
    await startExam(page)

    for (const label of ['Not Answered', 'Marked for Review']) {
      const legend = page.getByText(label, { exact: true }).first()
      await expect(legend).toBeVisible()
      expect(await legend.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    }
  })
})
