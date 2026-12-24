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
test.beforeEach(async ({ page }) => {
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

test('home page renders', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'はじめに' })).toBeVisible()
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
  await expect(page.getByRole('heading', { name: 'Get started' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('button', { name: '日本語' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: 'はじめに' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
})
