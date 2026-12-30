import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { toQueryString, type ListParams } from '@/hooks/use-list-params'
import { apiFetch } from '@/lib/api'

import { itemListSchema, itemSchema, type ItemInput } from './schema'

export const itemKeys = {
  all: ['items'] as const,
  list: (params: ListParams) => [...itemKeys.all, 'list', params] as const,
  detail: (id: string) => [...itemKeys.all, 'detail', id] as const,
}

export function useItems(params: ListParams) {
  return useQuery({
    queryKey: itemKeys.list(params),
    queryFn: ({ signal }) => apiFetch(`/items?${toQueryString(params)}`, itemListSchema, { signal }),
    placeholderData: (previous) => previous,
  })
}

export function useItem(id: string) {
  return useQuery({
    queryKey: itemKeys.detail(id),
    queryFn: ({ signal }) => apiFetch(`/items/${encodeURIComponent(id)}`, itemSchema, { signal }),
  })
}

export function useCreateItem() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: ItemInput) =>
      apiFetch('/items', itemSchema, {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: itemKeys.all })
    },
  })
}
