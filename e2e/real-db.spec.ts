import { expect, test } from '@playwright/test'

/**
 * Serve-web + real API + real PostgreSQL end-to-end. Runs only under
 * playwright.real.config.ts (E2E_REAL_DB=1), which starts the built API
 * against a test database and serve-web in front of it. The normal
 * stubbed suite skips this file.
 */
const enabled = process.env.E2E_REAL_DB === '1'
const adminHeaders = { 'content-type': 'application/json', 'x-dev-admin': '1' }

test.skip(!enabled, 'real-DB E2E runs under playwright.real.config.ts')

test('definition to publish to viewer SSR through the real database', async ({
  page,
  request,
}) => {
  const definition = {
    schemaVersion: 1,
    site: { name: '実DBサイト', description: '実DB経由の閲覧です。', searchInflow: true },
    operations: { backupFrequency: 'weekly' },
    permissions: { editorScope: 'all' },
    recordTypes: {
      child: {
        label: 'レビュー',
        fields: [
          {
            id: 'title',
            label: '題名',
            type: 'string',
            required: true,
            visibleToViewer: true,
            order: 0,
          },
        ],
      },
      parent: {
        label: '店舗',
        fields: [
          {
            id: 'name',
            label: '店名',
            type: 'string',
            required: true,
            visibleToViewer: true,
            order: 0,
          },
        ],
      },
    },
    display: {
      list: { format: 'card', fields: [] },
      detail: { fields: [] },
      searchFields: [],
      filterFields: [],
      sortFields: [],
    },
  }
  const current = await request.get('/api/definition', { headers: adminHeaders })
  expect(current.ok()).toBeTruthy()
  const { version } = (await current.json()) as { version: number }
  const saved = await request.put('/api/definition', {
    headers: adminHeaders,
    data: { expectedVersion: version, document: definition },
  })
  expect(saved.ok()).toBeTruthy()

  const created = await request.post('/api/records', {
    headers: adminHeaders,
    data: { values: { name: '実DBの店' } },
  })
  expect(created.status()).toBe(201)
  const record = (await created.json()) as { id: string }

  // Draft detail is 404 from SSR, without revealing existence.
  const draft = await request.get(`/records/${record.id}`)
  expect(draft.status()).toBe(404)

  const published = await request.post(`/api/records/${record.id}/publish`, {
    headers: adminHeaders,
  })
  expect(published.ok()).toBeTruthy()

  // SSR HTML itself carries the body text and title (crawler view),
  // before any client JavaScript runs.
  const listHtml = await (await request.get('/')).text()
  expect(listHtml).toContain('実DBの店')
  expect(listHtml).toContain('<title>実DBサイト</title>')
  const detail = await request.get(`/records/${record.id}`)
  expect(detail.status()).toBe(200)
  expect(detail.headers()['cache-control']).toContain('no-store')
  expect(await detail.text()).toContain('実DBの店')

  // Child: published while the parent is published shows inside the
  // parent detail and at its own URL; unpublishing the parent hides it.
  const childCreated = await request.post('/api/records', {
    headers: adminHeaders,
    data: {
      recordType: 'child',
      parentId: record.id,
      values: { title: '実DBレビュー' },
    },
  })
  expect(childCreated.status()).toBe(201)
  const child = (await childCreated.json()) as { id: string }
  expect((await request.get(`/records/${child.id}`)).status()).toBe(404)
  const childPublished = await request.post(`/api/records/${child.id}/publish`, {
    headers: adminHeaders,
  })
  expect(childPublished.ok()).toBeTruthy()
  const parentHtml = await (await request.get(`/records/${record.id}`)).text()
  expect(parentHtml).toContain('実DBレビュー')
  const childDetail = await request.get(`/records/${child.id}`)
  expect(childDetail.status()).toBe(200)
  expect(await childDetail.text()).toContain('実DBの店')

  // Keyword search and paging run against the real database through SSR.
  const searched = await (await request.get('/?q=実DBの店')).text()
  expect(searched).toContain('実DBの店')
  const noHit = await (await request.get('/?q=存在しない店名xyz')).text()
  expect(noHit).toContain('公開されているレコードがありません')
  const apiList = await request.get('/api/public/records?q=実DB&pageSize=1')
  expect(apiList.ok()).toBeTruthy()
  const apiBody = (await apiList.json()) as { total: number; records: unknown[] }
  expect(apiBody.total).toBeGreaterThanOrEqual(1)
  expect(apiBody.records).toHaveLength(1)

  // Hydrated browser view reaches the same detail.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '実DBサイト' })).toBeVisible()
  await page.getByRole('link', { name: '実DBの店' }).click()
  await expect(page).toHaveURL(new RegExp(`/records/${record.id}$`))
  await expect(page.getByRole('heading', { name: '実DBの店' })).toBeVisible()
})
