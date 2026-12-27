import { useQuery } from '@tanstack/react-query'

import { apiFetch } from '@/lib/api'

import { publicDetailSchema, publicListSchema } from './schema'

/** Query parameters the viewer list understands; everything else is dropped. */
export function publicListParams(search: URLSearchParams): URLSearchParams {
  const params = new URLSearchParams()
  for (const key of ['q', 'sort', 'order', 'page', 'pageSize']) {
    const value = search.get(key)
    if (value) params.set(key, value)
  }
  for (const value of search.getAll('filter')) params.append('filter', value)
  for (const [key, value] of search) {
    if (key.startsWith('f_') && value !== '') params.set(key, value)
  }
  return params
}

export function usePublicRecords(enabled: boolean, search: URLSearchParams) {
  const params = publicListParams(search)
  const query = params.toString()
  return useQuery({
    queryKey: ['public', 'records', query],
    enabled,
    queryFn: ({ signal }) =>
      apiFetch(`/public/records${query ? `?${query}` : ''}`, publicListSchema, { signal }),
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
