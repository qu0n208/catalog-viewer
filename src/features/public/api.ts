import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/lib/api'

import { publicDetailSchema, publicListSchema } from './schema'

export function usePublicRecords(enabled: boolean) {
  return useQuery({
    queryKey: ['public', 'records'],
    enabled,
    queryFn: ({ signal }) => apiFetch('/public/records', publicListSchema, { signal }),
  })
}

export function usePublicRecord(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['public', 'records', id],
    enabled: enabled && id !== '',
    queryFn: ({ signal }) =>
      apiFetch(`/public/records/${encodeURIComponent(id)}`, publicDetailSchema, { signal }),
  })
}
