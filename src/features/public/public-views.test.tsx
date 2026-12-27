import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'

import type { FieldDefinition } from '@/features/definition/schema'

import { PublicListView } from './public-views'
import type { PublicList } from './schema'

const fields: FieldDefinition[] = [
  { id: 'name', label: '店名', type: 'string', required: true, visibleToViewer: true, order: 0 },
  {
    id: 'score',
    label: '評価',
    type: 'number',
    required: false,
    visibleToViewer: true,
    order: 1,
    min: 0,
    max: 5,
  },
  {
    id: 'place',
    label: '位置',
    type: 'location',
    required: false,
    visibleToViewer: true,
    order: 2,
  },
]
const childFields: FieldDefinition[] = [
  { id: 'title', label: '題名', type: 'string', required: true, visibleToViewer: true, order: 0 },
]

function listData(format: PublicList['display']['list']['format']): PublicList {
  return {
    site: { name: '店舗一覧', description: '', searchInflow: true },
    parentLabel: '店舗',
    childLabel: 'レビュー',
    fields,
    parentFields: fields,
    childFields,
    display: {
      list: { format, fields: [] },
      detail: { fields: [] },
      searchFields: [],
      filterFields: [],
      sortFields: [],
    },
    records: [
      {
        id: 'record-1',
        recordType: 'parent',
        parentId: null,
        values: { name: '店A', score: 4.5, place: { latitude: 35, longitude: 135.7 } },
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
      {
        id: 'record-2',
        recordType: 'parent',
        parentId: null,
        values: { name: '店B', score: 3, place: { latitude: 34.6, longitude: 135.5 } },
        updatedAt: '2026-12-19T00:00:00.000Z',
      },
    ],
    children: [
      {
        id: 'child-1',
        recordType: 'child',
        parentId: 'record-1',
        values: { title: 'レビュー1' },
        updatedAt: '2026-12-20T00:00:00.000Z',
      },
    ],
    total: 2,
    page: 1,
    pageSize: 20,
  }
}

function renderList(format: PublicList['display']['list']['format']) {
  return render(
    <MemoryRouter>
      <PublicListView data={listData(format)} locale="ja" />
    </MemoryRouter>,
  )
}

describe('PublicListView formats', () => {
  it('renders the card format with search controls', () => {
    renderList('card')
    expect(screen.getByRole('link', { name: '店A' })).toHaveAttribute(
      'href',
      '/records/record-1',
    )
    expect(screen.getByLabelText('キーワード検索')).toBeInTheDocument()
    expect(screen.getByLabelText('並び替え')).toBeInTheDocument()
  })

  it('renders the table format', () => {
    renderList('table')
    expect(screen.getByRole('columnheader', { name: '評価' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '店B' })).toBeInTheDocument()
  })

  it('renders representative points on the map with a text alternative', () => {
    renderList('map')
    expect(screen.getByRole('img', { name: '地図' })).toBeInTheDocument()
    expect(screen.getByText(/35, 135.7/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '店A' })).toHaveAttribute(
      'href',
      '/records/record-1',
    )
  })

  it('renders mini graphs on cards', () => {
    renderList('miniGraph')
    expect(screen.getAllByRole('img', { name: '店A' }).length).toBeGreaterThan(0)
  })

  it('renders numeric bars with values', () => {
    renderList('numericBar')
    expect(screen.getByRole('img', { name: '評価: 4.5' })).toBeInTheDocument()
  })

  it('renders the tree format with children nested under parents', () => {
    renderList('tree')
    expect(screen.getByRole('link', { name: 'レビュー1' })).toHaveAttribute(
      'href',
      '/records/child-1',
    )
  })

  it('renders pagination when there are multiple pages', () => {
    const data = { ...listData('card'), total: 45, page: 2, pageSize: 20 }
    render(
      <MemoryRouter>
        <PublicListView data={data} locale="ja" search={new URLSearchParams('q=店')} />
      </MemoryRouter>,
    )
    expect(screen.getByText(/2 \/ 3 ページ/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '次のページ →' })).toHaveAttribute(
      'href',
      '/?q=%E5%BA%97&page=3',
    )
  })
})
