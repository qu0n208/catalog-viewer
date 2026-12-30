import { describe, expect, it } from 'vitest'

import { renderViewer, viewerRoute } from './entry-server'

const site = {
  site: { name: 'サンプルサイト', description: '説明文です。', searchInflow: true },
  parentLabel: '店舗',
  childLabel: null,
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
  parentFields: [],
  childFields: [],
  display: {
    list: { format: 'card', fields: [] },
    detail: { fields: [], graph: 'bar' },
    searchFields: [],
    filterFields: [],
    sortFields: [],
  },
}
const record = {
  id: 'record-1',
  recordType: 'parent',
  parentId: null,
  values: { name: '店A' },
  updatedAt: '2026-12-20T00:00:00.000Z',
}

describe('viewer SSR', () => {
  it('recognizes only viewer paths', () => {
    expect(viewerRoute('/')).toEqual({ kind: 'list' })
    expect(viewerRoute('/en')).toEqual({ kind: 'list' })
    expect(viewerRoute('/records/abc')).toEqual({ kind: 'detail', id: 'abc' })
    expect(viewerRoute('/en/records/abc')).toEqual({ kind: 'detail', id: 'abc' })
    expect(viewerRoute('/admin/records')).toBeNull()
    expect(viewerRoute('/about')).toBeNull()
  })

  it('renders list HTML with body text, title and description', async () => {
    const result = await renderViewer('/', async () => ({ ...site, records: [record] }))
    expect(result?.status).toBe(200)
    expect(result?.title).toBe('サンプルサイト')
    expect(result?.description).toBe('説明文です。')
    expect(result?.appHtml).toContain('店A')
    expect(result?.appHtml).toContain('href="/records/record-1"')
  })

  it('renders detail HTML and 404s unpublished records', async () => {
    const detail = await renderViewer('/records/record-1', async () => ({
      ...site,
      record,
      children: [],
      parent: null,
    }))
    expect(detail?.status).toBe(200)
    expect(detail?.title).toContain('店A')
    expect(detail?.appHtml).toContain('店名')

    const missing = await renderViewer('/records/draft-1', async () => null)
    expect(missing?.status).toBe(404)
    expect(missing?.appHtml).toContain('ページが見つかりません')
  })

  it('forwards allowlisted list query parameters to the public API', async () => {
    const seen: string[] = []
    const result = await renderViewer('/?q=店&sort=name&order=asc&page=2&evil=1', async (path) => {
      seen.push(path)
      return { ...site, records: [record], children: [], total: 1, page: 2, pageSize: 20 }
    })
    expect(result?.status).toBe(200)
    expect(seen[0]).toContain('/public/records?')
    expect(seen[0]).toContain('sort=name')
    expect(seen[0]).toContain('page=2')
    expect(seen[0]).not.toContain('evil')
    expect(result?.appHtml).toContain('店A')
  })

  it('renders English UI under /en', async () => {
    const result = await renderViewer('/en', async () => ({ ...site, records: [] }))
    expect(result?.locale).toBe('en')
    expect(result?.appHtml).toContain('No published records yet.')
  })

  it('sets canonical/OGP meta and noindex from the search-inflow setting', async () => {
    const list = await renderViewer('/?q=x', async () => ({ ...site, records: [record] }))
    expect(list?.canonicalPath).toBe('/')
    expect(list?.noindex).toBe(false)
    expect(list?.ogType).toBe('website')

    const offSite = { ...site, site: { ...site.site, searchInflow: false } }
    const detail = await renderViewer('/records/record-1', async () => ({
      ...offSite,
      record,
      children: [],
      parent: null,
    }))
    expect(detail?.canonicalPath).toBe('/records/record-1')
    expect(detail?.noindex).toBe(true)
    expect(detail?.ogType).toBe('article')
    expect(detail?.ogImagePath).toBeUndefined()

    const missing = await renderViewer('/records/draft-1', async () => null)
    expect(missing?.noindex).toBe(true)
  })
})
