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
    detail: { fields: [] },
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
    expect(viewerRoute('/items')).toBeNull()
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

  it('renders English UI under /en', async () => {
    const result = await renderViewer('/en', async () => ({ ...site, records: [] }))
    expect(result?.locale).toBe('en')
    expect(result?.appHtml).toContain('No published records yet.')
  })
})
