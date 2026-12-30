import { http, HttpResponse } from 'msw'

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
]
