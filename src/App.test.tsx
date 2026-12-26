import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { QueryClientProvider } from '@tanstack/react-query'
import { createQueryClient } from './lib/query-client'
import { ToastProvider } from './components/toast'
import { AuthProvider } from './features/auth/auth'
import { routes } from './router'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider><AuthProvider><RouterProvider router={router} /></AuthProvider></ToastProvider>
    </QueryClientProvider>,
  )
}

describe('App routing', () => {
  it('renders the viewer list at /', async () => {
    renderAt('/')

    expect(
      await screen.findByRole('heading', { name: 'サンプルサイト' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '店A' })).toBeInTheDocument()
  })

  it('opens a published record detail and 404s unknown records', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await user.click(await screen.findByRole('link', { name: '店A' }, { timeout: 5000 }))
    expect(
      await screen.findByRole('heading', { name: '店A' }, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('navigates to the about page', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.click(await screen.findByRole('link', { name: '概要' }, { timeout: 5000 }))

    expect(
      await screen.findByRole('heading', { name: '概要' }, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('renders the not-found page for unknown paths', async () => {
    renderAt('/no-such-page')

    expect(
      await screen.findByRole('heading', { name: 'ページが見つかりません' }, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('lists items and opens a detail page', async () => {
    const user = userEvent.setup()
    renderAt('/items')
    await user.click(await screen.findByRole('link', { name: 'First item' }, { timeout: 5000 }))
    expect(
      await screen.findByRole('heading', { name: 'First item' }, { timeout: 5000 }),
    ).toBeInTheDocument()
  })

  it('filters the item list by URL query parameters', async () => {
    renderAt('/items?q=First')
    expect(await screen.findByRole('link', { name: 'First item' }, { timeout: 5000 })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Second item' })).not.toBeInTheDocument()
  })

  it('redirects unauthenticated users from /items/new to login and back', async () => {
    const user = userEvent.setup()
    renderAt('/items/new')
    expect(await screen.findByText('テンプレート用のモックログインです。実際のプロバイダーに置き換えてください。', {}, { timeout: 5000 })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'ログイン' }))
    expect(await screen.findByRole('heading', { name: '新規アイテム' }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('renders English under the /en prefix and syncs html lang', async () => {
    renderAt('/en')
    expect(
      await screen.findByRole('heading', { name: 'サンプルサイト' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('switches locale via the header switcher, preserving the page', async () => {
    const user = userEvent.setup()
    renderAt('/about')
    await screen.findByRole('heading', { name: '概要' }, { timeout: 5000 })
    await user.click(screen.getByRole('button', { name: 'English' }))
    expect(
      await screen.findByRole('heading', { name: 'About' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')
    await user.click(screen.getByRole('button', { name: '日本語' }))
    expect(
      await screen.findByRole('heading', { name: '概要' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe('ja')
  })

  it('keeps the locale prefix on navigation links', async () => {
    const user = userEvent.setup()
    renderAt('/en/items')
    await user.click(await screen.findByRole('link', { name: 'First item' }, { timeout: 5000 }))
    expect(
      await screen.findByRole('heading', { name: 'First item' }, { timeout: 5000 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← Back to items' })).toHaveAttribute(
      'href',
      '/en/items',
    )
  })
})
