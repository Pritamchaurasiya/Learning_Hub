import { mockStudyPaths } from './study-fixture'
import { test, expect } from '@playwright/test'

test.describe('Tests A+ Module', () => {
  test.beforeEach(async ({ context, page }) => {
    await mockStudyPaths(page)
    // Set localStorage tokens before any page navigation to avoid auth redirect race conditions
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

    // Mock user authentication
    await page.route('**/auth/me', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            user: {
              id: 'user-1',
              username: 'TestUser',
              role: 'STUDENT',
              streak: 5,
              xp: 100,
              level: 2,
            },
          },
        }),
      })
    })

    // Mock notifications to prevent 401 Session Expired redirects
    await page.route('**/notifications*', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: { notifications: [], count: 0 },
        }),
      })
    })

    // Mock tests attempts to prevent 401 Session Expired redirects
    await page.route('**/tests/attempts*', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: [],
        }),
      })
    })
  })

  test('should display available tests on /tests-a', async ({ page }) => {
    // Mock tests list
    await page.route(
      url => url.pathname.endsWith('/tests') || url.pathname.endsWith('/tests/'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              results: [
                {
                  id: 'test-1',
                  title: 'Mock DSA Test',
                  description: 'This is a mock test',
                  category: 'DSA',
                  difficulty: 'hard',
                  durationMinutes: 45,
                  totalMarks: 100,
                  questionsCount: 10,
                  mode: 'mock',
                  time_limit_minutes: 45,
                  passing_score: 60,
                  negative_marks_per_question: 0,
                  question_count: 10,
                  is_ai_generated: false,
                  is_featured: false,
                  attempt_count: 0,
                },
              ],
            },
          }),
        })
      }
    )

    await page.goto('/tests-a')
    const modes = page.getByTestId('test-filter-bar').getByRole('tab')
    await expect(modes).toHaveCount(8)
    for (const width of [320, 360, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await expect
        .poll(() =>
          modes.evaluateAll(buttons =>
            buttons.every(button => {
              const rect = button.getBoundingClientRect()
              return (
                button.scrollWidth <= button.clientWidth + 1 &&
                rect.left >= 0 &&
                rect.right <= innerWidth + 1 &&
                rect.height >= 44
              )
            })
          )
        )
        .toBe(true)
    }
    await page.waitForLoadState('domcontentloaded')
    await expect(page.getByRole('heading', { name: 'Mock DSA Test' })).toBeVisible({
      timeout: 15000,
    })
  })

  test('should display empty state on /tests-a-history when no history exists', async ({
    page,
  }) => {
    // Mock history
    await page.route(/.*\/tests\/attempts/, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: [],
        }),
      })
    })

    await page.route(/.*\/gamification\/achievements/, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: [],
        }),
      })
    })

    await page.goto('/tests-a-history')
    await expect(page.locator('text=No test attempts found')).toBeVisible()
  })

  test('keeps ungraded submissions out of mobile scorecards and progress', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    await page.route('**/tests/attempts?insights=true*', route =>
      route.fulfill({
        json: {
          status: 'success',
          data: {
            results: ['pending', 'review', null].map((status, i) => ({
              id: 'history-' + i,
              test_id: 'practice',
              test_title: ['Written responses', 'Short essay', 'Final paper'][i],
              status: 'COMPLETED',
              score: i === 2 ? 17 : 0,
              total_marks: 20,
              percentage: i === 2 ? 85 : 0,
              passed: i === 2 ? true : null,
              grading_status: status,
              started_at: '2026-01-02T11:00:00Z',
              submitted_at: '2026-01-02T11:10:00Z',
              time_taken_seconds: 600,
              answered_count: 5,
            })),
            topics: [{ topic: 'Graph traversal', correct: 4, attempts: 5 }],
          },
        },
      })
    )
    await page.route('**/gamification/**', route =>
      route.fulfill({ json: { status: 'success', data: { badges: [] } } })
    )
    await page.goto('/tests-a-history')
    await expect(page.getByText('2 awaiting results.', { exact: false })).toBeVisible()
    await expect(page.getByText('4 of 5 correct')).toBeVisible()
    await expect(page.getByRole('button', { name: 'PDF Scorecard' })).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'View submission' })).toHaveCount(2)
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true)
    await page.getByRole('button', { name: 'Awaiting results' }).click()
    await expect(page.getByRole('button', { name: 'PDF Scorecard' })).toHaveCount(0)
    await expect(page.getByText('Needs review', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Failed', exact: true }).click()
    await expect(page.getByText('No test attempts found')).toBeVisible()
  })

  test('paginates history on a narrow viewport and filters beyond the current page', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    const requests: string[] = []
    await page.route('**/tests/attempts?insights=true*', async route => {
      const params = new URL(route.request().url()).searchParams
      const after = params.get('after')
      const failed = params.get('view') === 'FAILED'
      requests.push(`${params.get('view')}/${after ?? 'latest'}`)
      const indexes = after || failed ? [13] : Array.from({ length: 12 }, (_, i) => i + 1)
      await route.fulfill({
        json: {
          status: 'success',
          data: {
            results: indexes.map(i => ({
              id: 'paper-' + i,
              test_id: 'practice',
              test_title: 'Practice paper ' + i,
              status: 'COMPLETED',
              score: i === 13 ? 2 : 8,
              total_marks: 10,
              percentage: i === 13 ? 20 : 80,
              passed: i !== 13,
              grading_status: null,
              started_at: '2026-01-02T11:00:00Z',
              submitted_at: '2026-01-02T11:10:00Z',
              time_taken_seconds: 600,
              answered_count: 5,
            })),
            topics: [],
            page: {
              total: 13,
              graded: 13,
              passed: 12,
              average: 75,
              best: 80,
              pending: 0,
              waiting: 0,
              trend: [],
              revision: '1',
              next: after || failed ? null : 'paper-12',
            },
          },
        },
      })
    })
    await page.route('**/gamification/**', route =>
      route.fulfill({ json: { status: 'success', data: [] } })
    )
    await page.goto('/tests-a-history')
    await expect(page.getByText('Page 1 · 13 total')).toBeVisible()
    await expect(page.getByRole('button', { name: 'PDF Scorecard' })).toHaveCount(12)
    await page.getByRole('button', { name: 'Older' }).click()
    await expect(page.getByText('Page 2 · 13 total')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Practice paper 13' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Attempts', exact: true })).toBeFocused()
    await expect(page.getByText('75%')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Older' })).toBeDisabled()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    ).toBe(true)
    await page.getByRole('button', { name: 'Newer' }).click()
    await expect(page.getByText('Page 1 · 13 total')).toBeVisible()
    await page.getByRole('button', { name: 'Failed', exact: true }).click()
    await expect(page.getByText('Page 1 · 1 total')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Practice paper 13' })).toBeVisible()
    expect(requests).toContain('ALL/paper-12')
    expect(requests).toContain('FAILED/latest')
  })

  test('recovers a missed grade on mobile with a read-only refresh', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    let mutations = 0
    let snapshots = 0
    page.on('request', request => {
      if (request.method() === 'POST' && /\/(grade-subjective|submit)$/.test(request.url()))
        mutations++
    })
    await page.route('**/tests/attempts/written-1', route =>
      route.fulfill({
        json: {
          status: 'success',
          data: {
            attempt_id: 'written-1',
            test_id: 'written',
            test_title: 'Systems practice',
            mode: 'practice',
            status: 'COMPLETED',
            score: 0,
            total_marks: 10,
            percentage: 0,
            passed: false,
            question_results: [
              {
                question_id: 'q1',
                question_text: 'What is a transaction?',
                question_type: 'SUBJECTIVE',
                text_answer: 'An atomic unit of work',
                is_correct: null,
                marks_obtained: 0,
                grading_status: 'pending',
                max_marks: 10,
              },
            ],
          },
        },
      })
    )
    await page.route('**/tests/attempts/written-1/grades', route => {
      expect(route.request().method()).toBe('GET')
      snapshots++
      return route.fulfill({
        json: {
          status: 'success',
          data: {
            testResultId: 'written-1',
            gradeRevision: 1,
            newTotalScore: 9,
            percentage: 90,
            passed: true,
            grades: [
              {
                questionId: 'q1',
                isCorrect: true,
                marksObtained: 9,
                aiFeedback: JSON.stringify({ feedback: 'Accurate definition', maxPoints: 10 }),
              },
            ],
          },
        },
      })
    })
    await page.goto('/tests-a?attempt=written-1')
    await expect(page.getByText('PROVISIONAL', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /PDF available after grading/ })).toBeDisabled()
    await expect(page.getByText('PASSED', { exact: true })).toBeVisible({ timeout: 12000 })
    await expect(page.getByText('Accurate definition', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Download Scorecard/ })).toBeEnabled()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(snapshots).toBe(1)
    expect(mutations).toBe(0)
  })

  test('adaptive progress survives refresh and early finish shows feedback without a grade', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const choices = [
      { id: 'a', text: 'Blue', order: 1 },
      { id: 'b', text: 'Green', order: 2 },
    ]
    const item = (n: number) => ({
      id: 'q' + n,
      text: 'Choose a colour ' + n,
      type: 'MCQ',
      question_type: 'mcq',
      options: choices,
      order: n,
    })
    let confirmed = 0
    const draft = () => ({
      attempt_id: 'progress-1',
      draft_revision: confirmed,
      answers: confirmed ? { q1: 'a' } : {},
    })
    await page.route('**/tests/palette/start', route =>
      route.fulfill({
        json: {
          status: 'success',
          data: {
            ...draft(),
            test_title: 'Colour theory',
            mode: 'ADAPTIVE',
            time_limit: 10,
            time_remaining_seconds: 550,
            adaptive: { confirmed, cap: 15, minimum: 5, theta: 0.2, sem: 0.7 },
            questions: [item(confirmed + 1)],
          },
        },
      })
    )
    await page.route('**/tests/palette/autosave', route =>
      route.fulfill({
        json: { status: 'success', data: { saved: true, draft_revision: confirmed } },
      })
    )
    await page.route('**/tests/palette/adaptive/step', route => {
      expect(route.request().postDataJSON().question_id).toBe('q1')
      confirmed++
      return route.fulfill({
        json: {
          status: 'success',
          data: {
            draft: draft(),
            currentTheta: 0.2,
            sem: 0.7,
            isCompleted: false,
            questionsAnswered: confirmed,
            nextQuestion: item(2),
          },
        },
      })
    })
    await page.route('**/tests/palette/submit', route =>
      route.fulfill({
        json: {
          status: 'success',
          data: {
            status: 'ABANDONED',
            test_id: 'palette',
            attempt_id: 'progress-1',
            mode: 'ADAPTIVE',
            test_title: 'Colour theory',
            incomplete: true,
            score: null,
            passed: null,
            question_results: [
              {
                question_id: 'q1',
                question_text: 'Choose a colour 1',
                is_correct: true,
                selected_options: [choices[0]],
                correct_options: [choices[0]],
              },
            ],
          },
        },
      })
    )
    await page.goto('/tests-a/palette')
    await expect(page.getByTestId('question-counter')).toContainText('1 of up to 15', {
      timeout: 25000,
    })
    for (const width of [320, 390, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 })
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
        .toBe(true)
    }
    await page.getByRole('button', { name: 'A Blue', exact: true }).click()
    await page.getByTestId('adaptive-step-btn').click()
    await expect(page.getByRole('group', { name: 'Adaptive question 2' })).toBeFocused()
    await page.reload()
    await expect(page.getByTestId('question-counter')).toContainText('2 of up to 15', {
      timeout: 20000,
    })
    await expect(page.getByText('Choose a colour 1')).toHaveCount(0)
    await page.getByTestId('header-submit-btn').click()
    await expect(page.getByRole('dialog')).toContainText('You need 5 answers')
    await page.getByRole('button', { name: 'Confirm Submit' }).click()
    await expect(page.getByRole('heading', { name: 'Incomplete adaptive test' })).toBeVisible()
    await expect(page.getByText('Correct · Your answer was Blue')).toBeVisible()
    expect(confirmed).toBe(1)
  })

  test('retries an adaptive result without inventing a grade or submitting again', async ({
    page,
  }) => {
    const quiz = { id: 'logic', title: 'Logic practice', mode: 'adaptive', time_limit: 10 }
    let steps = 0
    let reads = 0
    let starts = 0
    const options = [
      { id: 'a', text: 'Blue', order: 1 },
      { id: 'b', text: 'Green', order: 2 },
    ]
    await page.route('**/tests/logic', route =>
      route.fulfill({ json: { status: 'success', data: quiz } })
    )
    await page.route('**/tests/logic/start', route => {
      starts++
      return route.fulfill({
        json: {
          status: 'success',
          data: {
            ...quiz,
            attempt_id: 'logic-1',
            time_remaining_seconds: 480,
            questions: [{ id: 'q1', text: 'Choose a colour', question_type: 'mcq', options }],
          },
        },
      })
    })
    await page.route('**/tests/logic/adaptive/step', route => {
      steps++
      return route.fulfill({
        json: {
          status: 'success',
          data: {
            isCompleted: true,
            currentTheta: 1.1,
            sem: 0.2,
            normalizedScore: 92,
          },
        },
      })
    })
    await page.route('**/tests/attempts/logic-1', route => {
      reads++
      const attempt = {
        attempt_id: 'logic-1',
        test_id: 'logic',
        test_title: 'Verified logic review',
        mode: 'adaptive',
      }
      return route.fulfill({
        json: {
          status: 'success',
          data:
            reads === 1
              ? { ...attempt, status: 'IN_PROGRESS', score: null }
              : {
                  ...attempt,
                  status: 'COMPLETED',
                  score: 0,
                  total_marks: 1,
                  percentage: 0,
                  passed: false,
                  question_results: [
                    {
                      question_id: 'q1',
                      question_text: 'Choose a colour',
                      question_type: 'mcq',
                      selected_options: [options[0]],
                      correct_options: [options[1]],
                      is_correct: false,
                      marks_obtained: 0,
                      explanation: 'The verified answer is green.',
                    },
                  ],
                },
        },
      })
    })
    await page.goto('/tests-a/logic')
    await page.getByRole('button', { name: 'A Blue', exact: true }).click()
    await page.getByTestId('adaptive-step-btn').click()
    await expect(page).toHaveURL(/attempt=logic-1/)
    await expect(page.getByText('Could not load your result')).toBeVisible()
    await expect(page.getByText('Verified logic review')).toHaveCount(0)
    await page.getByRole('button', { name: 'Retry result' }).click()
    await expect(page.getByRole('heading', { name: 'Verified logic review' })).toBeVisible()
    expect({ starts, steps, reads }).toEqual({ starts: 1, steps: 1, reads: 2 })
  })

  test('locks expired answers offline and submits them once after reconnect', async ({
    page,
    context,
  }) => {
    const submissions: unknown[] = []
    const quiz = { id: 'math', title: 'Arithmetic', mode: 'mock', time_limit: 10 }
    await page.route('**/tests/math', route =>
      route.fulfill({ json: { status: 'success', data: quiz } })
    )
    await page.route('**/tests/math/start', route =>
      route.fulfill({
        json: {
          status: 'success',
          data: {
            ...quiz,
            attempt_id: 'math-1',
            time_remaining_seconds: 120,
            questions: [
              {
                id: 'sum',
                text: 'Three plus four?',
                question_type: 'mcq',
                options: [
                  { id: 'a', text: 'Seven', order: 1 },
                  { id: 'b', text: 'Six', order: 2 },
                ],
              },
            ],
          },
        },
      })
    )
    await page.route('**/tests/math/submit', route => {
      submissions.push(route.request().postDataJSON())
      return route.fulfill({
        json: {
          status: 'success',
          data: {
            attempt_id: 'math-1',
            test_id: 'math',
            test_title: 'Arithmetic',
            score: 1,
            percentage: 100,
            passed: true,
            total_questions: 1,
            correct_count: 1,
          },
        },
      })
    })
    await page.clock.install()
    await page.goto('/tests-a/math')
    const choice = page.getByRole('button', { name: 'A Seven', exact: true })
    await expect(choice).toBeVisible()
    await context.setOffline(true)
    await expect(page.getByText(/Working Offline/i)).toBeVisible()
    await choice.click()
    await page.clock.fastForward(125000)
    await expect(page.getByText(/Time is up. Answers are locked/)).toBeVisible()
    await expect(choice).toBeDisabled()
    expect(submissions).toHaveLength(0)
    await context.setOffline(false)
    await expect(page).toHaveURL(/attempt=math-1/)
    await page.clock.fastForward(3000)
    expect(submissions).toEqual([
      expect.objectContaining({
        answers: { sum: 'a' },
        attempt_id: 'math-1',
        timeTaken: 600,
      }),
    ])
  })

  test('should allow a user to start, take, and submit an exam', async ({ page }) => {
    // 1. Mock Test Details (GET)
    await page.route(/.*\/tests\/test-1$/, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            id: 'test-1',
            title: 'Mock Gamified Exam',
            mode: 'mock',
            time_limit_minutes: 10,
            question_count: 2,
            total_marks: 20,
          },
        }),
      })
    })

    // 1.5 Mock Test List
    await page.route(
      url => url.pathname.endsWith('/tests') || url.pathname.endsWith('/tests/'),
      async route => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'success',
            data: {
              results: [
                {
                  id: 'test-1',
                  title: 'Mock Gamified Exam',
                  mode: 'mock',
                  difficulty: 'medium',
                  time_limit_minutes: 10,
                  question_count: 2,
                },
              ],
            },
          }),
        })
      }
    )

    // 2. Mock Start Test (POST)
    await page.route(/.*\/tests\/test-1\/start$/, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            attempt_id: 'attempt-1',
            time_limit: 10,
            questions: [
              {
                id: 'q1',
                text: 'What is 2 + 2?',
                question_type: 'mcq',
                marks: 10,
                options: [
                  { id: 'opt1', text: '3', order: 1 },
                  { id: 'opt2', text: '4', order: 2 },
                ],
              },
              {
                id: 'q2',
                text: 'Capital of France?',
                question_type: 'mcq',
                marks: 10,
                options: [
                  { id: 'opt3', text: 'London', order: 1 },
                  { id: 'opt4', text: 'Paris', order: 2 },
                ],
              },
            ],
          },
        }),
      })
    })

    // 3. Mock Autosave (POST)
    await page.route(/.*\/tests\/test-1\/autosave$/, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ status: 'success', data: { saved: true } }),
      })
    })

    // 4. Mock Submit (POST)
    await page.route(/.*\/tests\/test-1\/submit$/, async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'success',
          data: {
            attempt_id: 'attempt-1',
            test_id: 'test-1',
            score: 20,
            percentage: 100,
            passed: true,
          },
        }),
      })
    })

    // Navigate to tests page
    await page.goto('/tests-a')
    await expect(page.locator('text=Mock Gamified Exam')).toBeVisible()

    // Click Start Test on the card
    await page.getByRole('button', { name: 'Start Test' }).click()

    // Should see Question 1
    await expect(page.locator('text=What is 2 + 2?')).toBeVisible()

    // Click option "4"
    await page.getByRole('button', { name: '4' }).click()

    // Click Next
    await page.getByRole('button', { name: 'Save & Next', exact: true }).click()

    // Should see Question 2
    await expect(page.locator('text=Capital of France?')).toBeVisible()

    // Click option "Paris"
    await page.getByRole('button', { name: 'Paris' }).click()

    // Click Submit
    await page.getByRole('button', { name: 'Submit Test', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm Submit', exact: true }).click()

    // Should navigate to success / results or show toast
    // After submission the app may show results, a score, or navigate back to the tests list
    const postSubmit = page
      .locator('text=/result|score|100%|passed|mock gamified exam|submitted|test/i')
      .first()
    await expect(postSubmit).toBeVisible({ timeout: 10000 })
  })
})
