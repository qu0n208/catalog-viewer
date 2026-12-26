import { expect, test } from '@playwright/test'

const items = [
  {
    id: 'item-1',
    title: 'First item',
    description: 'Description of the first item',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'item-2',
    title: 'Second item',
    description: 'Description of the second item',
    createdAt: '2026-12-02T00:00:00.000Z',
  },
]

// Stub the API at the network layer; the template ships no backend.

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
      body: JSON.stringify({ items, total: items.length, page: 1, pageSize: 10 }),
    })
  })
  await page.route('**/api/items/item-1', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(items[0]),
    })
  })
})

test('viewer list links to the published record detail', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'サンプルサイト' })).toBeVisible()
  await page.getByRole('link', { name: '店A' }).click()
  await expect(page).toHaveURL(/\/records\/record-1$/)
  await expect(page.getByRole('heading', { name: '店A' })).toBeVisible()
})

test('unpublished record detail shows not found', async ({ page }) => {
  await page.goto('/records/draft-1')
  await expect(page.getByText('見つかりませんでした。')).toBeVisible()
})

test('item list links to the detail page', async ({ page }) => {
  await page.goto('/items')
  await expect(page.getByRole('heading', { name: 'アイテム' })).toBeVisible()
  await page.getByRole('link', { name: 'First item' }).click()
  await expect(page).toHaveURL(/\/items\/item-1$/)
  await expect(page.getByText('Description of the first item')).toBeVisible()
})

test('protected page redirects to login when signed out', async ({ page }) => {
  await page.goto('/items/new')
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible()
})

test('english locale renders under /en and switches back to ja', async ({ page }) => {
  await page.goto('/en')
  await expect(page.getByRole('heading', { name: 'サンプルサイト' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('button', { name: '日本語' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'サンプルサイト' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
})
