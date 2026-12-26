import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type TestInfo } from '@playwright/test'

// WCAG 2.2 AA baseline. Only serious/critical violations fail the
// build; minor/moderate findings are reported (console log, JSON
// attachment, and test annotation) so they can be triaged without
// blocking every change.
const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

// Cap the node targets kept per violation so attachments stay small
// even when a rule matches many elements.
const maxTargetsPerViolation = 5

type Violation = {
  id: string
  impact?: string | null
  help: string
  nodes: { target: unknown[] }[]
}

function formatViolation(label: string, violation: Violation) {
  return `[a11y] ${label} ${violation.impact} ${violation.id}: ${violation.help} (対象${violation.nodes.length}件)`
}

async function expectNoSeriousViolations(page: Page, testInfo: TestInfo, label: string) {
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze()
  const blocking = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  )
  const nonBlocking = results.violations.filter(
    (violation) => violation.impact === 'minor' || violation.impact === 'moderate',
  )

  // Report non-blocking findings where they survive a green CI run:
  // the job log (console), the HTML report (attachment/annotation).
  const reportLines = nonBlocking.map((violation) => formatViolation(label, violation))
  for (const line of reportLines) {
    console.log(line)
    testInfo.annotations.push({ type: 'a11y', description: line })
  }
  if (nonBlocking.length > 0) {
    await testInfo.attach(`a11y-non-blocking-${label.replaceAll('/', '_')}.json`, {
      body: JSON.stringify(
        nonBlocking.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          nodeCount: violation.nodes.length,
          targets: violation.nodes
            .slice(0, maxTargetsPerViolation)
            .map((node) => node.target.map(String).join(' ')),
        })),
        null,
        2,
      ),
      contentType: 'application/json',
    })
  }

  const summary = blocking.map((violation) => formatViolation(label, violation)).join('\n')
  expect(blocking, summary).toEqual([])
  return reportLines
}


const publicSite = {
  site: { name: 'サンプルサイト', description: '公開レコードの一覧です。', searchInflow: true },
  parentLabel: '店舗',
  childLabel: null,
  fields: [
    { id: 'name', label: '店名', type: 'string', required: true, visibleToViewer: true, order: 0 },
  ],
  parentFields: [],
  childFields: [],
  display: {
    list: { format: 'card', fields: [] },
    detail: { fields: [] },
    searchFields: [],
    filterFields: [],
    sortFields: [],
  },
}
const publicRecord = {
  id: 'record-1',
  recordType: 'parent',
  parentId: null,
  values: { name: '店A' },
  updatedAt: '2026-12-20T00:00:00.000Z',
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/public/records', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ...publicSite, records: [publicRecord] }),
    })
  })
  await page.route('**/api/public/records/record-1', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        ...publicSite,
        record: publicRecord,
        children: [],
        parent: null,
      }),
    })
  })
  await page.route('**/api/public/records/draft-1', async (route) => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Record not found' }),
    })
  })
  await page.route('**/api/items?*', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ items: [], total: 0, page: 1, pageSize: 10 }),
    })
  })
  await page.route('**/api/items/item-1', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'item-1',
        title: 'First item',
        description: 'Description of the first item',
        createdAt: '2026-12-01T00:00:00.000Z',
      }),
    })
  })
})

// Each target waits for its main content before axe runs, so lazy
// page chunks, i18n catalogs, and stubbed API responses have rendered
// (heading text also proves the right locale catalog loaded).
//
// Deliberately excluded:
// - /items/new: requires auth and is unreachable signed out in the
//   production build (mock auth disabled); its redirect target
//   /login is covered.
// - The rest of /en/*: both locale mounts share the same page
//   components, so /en and /en/items stand in for the English tree.
const targets: { path: string; ready: (page: Page) => Promise<void> }[] = [
  {
    path: '/',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: 'サンプルサイト' })).toBeVisible()
    },
  },
  {
    path: '/about',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: '概要' })).toBeVisible()
    },
  },
  {
    path: '/items',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: 'アイテム' })).toBeVisible()
      await expect(page.getByText('該当するアイテムがありません。')).toBeVisible()
    },
  },
  {
    path: '/items/item-1',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: 'First item' })).toBeVisible()
    },
  },
  {
    path: '/login',
    ready: async (page) => {
      await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible()
    },
  },
  {
    path: '/no-such-page',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible()
    },
  },
  {
    path: '/en',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: 'サンプルサイト' })).toBeVisible()
    },
  },
  {
    path: '/en/items',
    ready: async (page) => {
      await expect(page.getByRole('heading', { name: 'Items' })).toBeVisible()
      await expect(page.getByText('No items match.')).toBeVisible()
    },
  },
]

for (const { path, ready } of targets) {
  test(`no serious accessibility violations on ${path}`, async ({ page }, testInfo) => {
    await page.goto(path)
    await ready(page)
    await expectNoSeriousViolations(page, testInfo, path)
  })
}

// Meta tests for the reporting helper itself: non-blocking findings
// must be reported without failing, blocking ones must fail.
test('minor/moderate violations are reported without failing', async ({ page }, testInfo) => {
  // Disabling zoom via the viewport meta is a moderate
  // meta-viewport violation; nothing here is serious/critical.
  await page.setContent(
    '<!doctype html><html lang="en"><head><title>Meta</title>' +
      '<meta name="viewport" content="width=device-width, user-scalable=no"></head>' +
      '<body><main><h1>Title</h1></main></body></html>',
  )
  const reportLines = await expectNoSeriousViolations(page, testInfo, 'meta-minor-moderate')
  expect(reportLines.join('\n')).toContain('meta-viewport')
  expect(reportLines.join('\n')).toContain('moderate')
  expect(
    testInfo.annotations.some((annotation) => annotation.description?.includes('meta-viewport')),
  ).toBe(true)
  expect(testInfo.attachments.length).toBeGreaterThan(0)
})

test('serious/critical violations fail', async ({ page }, testInfo) => {
  // An image without alt text is a critical image-alt violation.
  await page.setContent(
    '<!doctype html><html lang="en"><head><title>Meta</title></head>' +
      '<body><main><h1>Title</h1><img src="x.png"></main></body></html>',
  )
  await expect(expectNoSeriousViolations(page, testInfo, 'meta-blocking')).rejects.toThrow(
    /image-alt/,
  )
})
