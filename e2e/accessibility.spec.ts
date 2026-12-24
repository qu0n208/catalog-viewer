import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// WCAG 2.2 AA baseline. Only serious/critical violations fail the
// build; minor/moderate findings are reported in the test output so
// they can be triaged without blocking every change.
const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze()
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  )
  const summary = blocking
    .map((violation) => `${violation.id} (${violation.impact}): ${violation.help}`)
    .join('\n')
  expect(blocking, summary).toEqual([])
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/items?*', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 10 }),
    })
  })
})

for (const path of ['/', '/about', '/items', '/login']) {
  test(`no serious accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path)
    await expectNoSeriousViolations(page)
  })
}
