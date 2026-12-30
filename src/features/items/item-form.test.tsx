import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/toast'
import { createQueryClient } from '@/lib/query-client'

import { ItemForm } from './item-form'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={createQueryClient()}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  )
}

describe('ItemForm', () => {
  it('shows a validation error when title is empty', async () => {
    const user = userEvent.setup()
    render(<ItemForm />, { wrapper })
    await user.click(screen.getByRole('button', { name: '保存' }))
    expect(await screen.findByText('タイトルは必須です。')).toBeInTheDocument()
  })

  it('submits valid input and calls onCreated', async () => {
    const user = userEvent.setup()
    const onCreated = vi.fn()
    render(<ItemForm onCreated={onCreated} />, { wrapper })
    await user.type(screen.getByLabelText('タイトル'), 'New item')
    await user.type(screen.getByLabelText('説明'), 'Details')
    await user.click(screen.getByRole('button', { name: '保存' }))
    await vi.waitFor(() => expect(onCreated).toHaveBeenCalledOnce())
  })
})
