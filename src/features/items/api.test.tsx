import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'

import { QueryState } from '@/components/query-state'
import { createQueryClient } from '@/lib/query-client'
import { server } from '@/mocks/server'

import { useItems } from './api'

function ItemList() {
  const query = useItems({ q: '', sort: 'createdAt-desc', page: 1, pageSize: 10 })
  return (
    <QueryState
      query={query}
      isEmpty={(data) => data.items.length === 0}
      emptyMessage="No items."
    >
      {(data) => (
        <ul>
          {data.items.map((item) => (
            <li key={item.id}>{item.title}</li>
          ))}
        </ul>
      )}
    </QueryState>
  )
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={(() => { const c = createQueryClient(); c.setDefaultOptions({ queries: { retry: false } }); return c })()}>
      {children}
    </QueryClientProvider>
  )
}

describe('useItems with MSW', () => {
  it('renders items from the mocked API', async () => {
    render(<ItemList />, { wrapper })
    expect(await screen.findByText('First item')).toBeInTheDocument()
    expect(screen.getByText('Second item')).toBeInTheDocument()
  })

  it('shows the empty state for an empty list', async () => {
    server.use(http.get('*/api/items', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 10 })))
    render(<ItemList />, { wrapper })
    expect(await screen.findByText('No items.')).toBeInTheDocument()
  })

  it('shows the error state when the request fails', async () => {
    server.use(
      http.get('*/api/items', () =>
        HttpResponse.json({ message: 'boom' }, { status: 500 }),
      ),
    )
    render(<ItemList />, { wrapper })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'データの読み込みに失敗しました。',
    )
  })
})
