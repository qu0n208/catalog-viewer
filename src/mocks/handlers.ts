import { http, HttpResponse } from 'msw'

import { itemInputSchema, type Item } from '@/features/items/schema'

export const mockItems: Item[] = Array.from({ length: 12 }, (_, i) => ({
  id: String(i + 1),
  title: i === 0 ? 'First item' : i === 1 ? 'Second item' : `Item ${i + 1}`,
  description: i === 0 ? 'A sample item served by MSW.' : 'Another sample item.',
  createdAt: `2026-12-${String(20 - i).padStart(2, '0')}T00:00:00.000Z`,
}))

let nextId = 100

const publicSite = {
  site: { name: 'サンプルサイト', description: '公開レコードの一覧です。', searchInflow: true },
  parentLabel: '店舗',
  childLabel: null,
  fields: [
    { id: 'name', label: '店名', type: 'string', required: true, visibleToViewer: true, order: 0 },
    { id: 'score', label: '評価', type: 'number', required: false, visibleToViewer: true, order: 1 },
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
const publicRecords = [
  { id: 'record-1', recordType: 'parent', parentId: null, values: { name: '店A', score: 4.5 }, updatedAt: '2026-12-20T00:00:00.000Z' },
]

export const handlers = [
  http.get('*/api/auth/me', () =>
    HttpResponse.json({ message: 'Not signed in' }, { status: 401 }),
  ),
  http.get('*/api/public/records', () =>
    HttpResponse.json({ ...publicSite, records: publicRecords }),
  ),
  http.get('*/api/public/records/:id', ({ params }) => {
    const record = publicRecords.find((candidate) => candidate.id === params.id)
    if (!record) return HttpResponse.json({ message: 'Record not found' }, { status: 404 })
    return HttpResponse.json({ ...publicSite, record, children: [], parent: null })
  }),
  http.get('*/api/items', ({ request }) => {
    const url = new URL(request.url)
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    const sort = url.searchParams.get('sort') ?? 'createdAt-desc'
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1)
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize')) || 10))
    const filtered = mockItems.filter(
      (item) => !q || item.title.toLowerCase().includes(q) || item.description.toLowerCase().includes(q),
    )
    const sorted = [...filtered].sort((a, b) => {
      switch (sort) {
        case 'title-asc': return a.title.localeCompare(b.title)
        case 'title-desc': return b.title.localeCompare(a.title)
        case 'createdAt-asc': return a.createdAt.localeCompare(b.createdAt)
        default: return b.createdAt.localeCompare(a.createdAt)
      }
    })
    const start = (page - 1) * pageSize
    return HttpResponse.json({ items: sorted.slice(start, start + pageSize), total: sorted.length, page, pageSize })
  }),
  http.post('*/api/items', async ({ request }) => {
    const parsed = itemInputSchema.safeParse(await request.json())
    if (!parsed.success) {
      return HttpResponse.json({ message: 'Validation failed' }, { status: 422 })
    }
    nextId += 1
    return HttpResponse.json(
      { id: String(nextId), ...parsed.data, createdAt: new Date().toISOString() },
      { status: 201 },
    )
  }),
  http.get('*/api/items/:id', ({ params }) => {
    const item = mockItems.find((candidate) => candidate.id === params.id)
    if (!item) return HttpResponse.json({ message: 'Not found' }, { status: 404 })
    return HttpResponse.json(item)
  }),
]
