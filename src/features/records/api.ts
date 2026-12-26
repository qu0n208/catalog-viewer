import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { apiFetch } from '@/lib/api'
import { env } from '@/lib/env'

import {
  recordListSchema,
  recordSchema,
  type CatalogRecord,
  type RecordStatus,
  type RecordValues,
} from './schema'

export const recordKeys = {
  all: ['records'] as const,
  list: (status?: RecordStatus) => ['records', 'list', status ?? 'all'] as const,
  detail: (id: string) => ['records', 'detail', id] as const,
}

function devAdminHeaders(): Record<string, string> | undefined {
  return env.VITE_DEV_ADMIN_ENABLED ? { 'X-Dev-Admin': '1' } : undefined
}

export function useRecords(status?: RecordStatus) {
  return useQuery({
    queryKey: recordKeys.list(status),
    queryFn: ({ signal }) =>
      apiFetch(`/records${status ? `?status=${status}` : ''}`, recordListSchema, {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}

export function useRecord(id: string) {
  return useQuery({
    queryKey: recordKeys.detail(id),
    enabled: id !== '',
    queryFn: ({ signal }) =>
      apiFetch(`/records/${encodeURIComponent(id)}`, recordSchema, {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}

export function useSaveRecord() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id?: string; values: RecordValues }) =>
      apiFetch(
        input.id ? `/records/${encodeURIComponent(input.id)}` : '/records',
        recordSchema,
        {
          method: input.id ? 'PUT' : 'POST',
          headers: devAdminHeaders(),
          body: JSON.stringify({ values: input.values }),
        },
      ),
    onSuccess: (saved: CatalogRecord) => {
      queryClient.setQueryData(recordKeys.detail(saved.id), saved)
      void queryClient.invalidateQueries({ queryKey: recordKeys.all })
    },
  })
}

export type RecordStatusAction = 'publish' | 'unpublish' | 'delete'

export function useRecordStatusAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; action: RecordStatusAction }) =>
      apiFetch(`/records/${encodeURIComponent(input.id)}/${input.action}`, recordSchema, {
        method: 'POST',
        headers: devAdminHeaders(),
      }),
    onSuccess: (saved: CatalogRecord) => {
      queryClient.setQueryData(recordKeys.detail(saved.id), saved)
      void queryClient.invalidateQueries({ queryKey: recordKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['public'] })
    },
  })
}
