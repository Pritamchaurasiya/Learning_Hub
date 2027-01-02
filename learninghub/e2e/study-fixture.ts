import type { Page } from '@playwright/test'

// Auth-mocked pages have no real session cookie for the protected study API.
// Keep their catalog deterministic without intercepting any authentication requests.
export async function mockStudyPaths(page: Page) {
  await page.route('**/recommendations/next-test*', route =>
    route.fulfill({ json: { status: 'success', data: [] } })
  )
  await page.route('**/study/paths', route =>
    route.fulfill({
      json: {
        status: 'success',
        data: [{ id: 'study-bca', slug: 'bca', name: 'BCA', countryId: 'in', subjects: [] }],
      },
    })
  )
}
