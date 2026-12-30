import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { apiFetch } from '@/lib/api'

import { useDefinition } from './api'

vi.mock('@/lib/env', () => ({
  env: { VITE_API_BASE_URL: '/api', VITE_DEV_ADMIN_ENABLED: true },
}))

vi.mock('@/lib/api', () => ({
  apiFetch: vi.fn(async () => ({ version: 1, document: {} })),
}))

describe('useDefinition', () => {
  it('sends the development administrator header when fetching the definition', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )

    const { result } = renderHook(() => useDefinition(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(apiFetch).toHaveBeenCalledWith(
      '/definition',
      expect.anything(),
      expect.objectContaining({
        headers: { 'X-Dev-Admin': '1' },
      }),
    )
  })
})
