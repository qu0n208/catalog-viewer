import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { apiFetch } from '@/lib/api'
import { env } from '@/lib/env'

import {
  recordHistorySchema,
  recordListSchema,
  recordSchema,
  tagSuggestionsSchema,
  type CatalogRecord,
  type RecordStatus,
  type RecordType,
  type RecordValues,
} from './schema'

export const recordKeys = {
  all: ['records'] as const,
  list: (filter: { status?: RecordStatus; parentId?: string; page?: number; pageSize?: number }) =>
    [
      'records',
      'list',
      filter.status ?? 'all',
      filter.parentId ?? '',
      filter.page ?? 1,
      filter.pageSize ?? 20,
    ] as const,
  detail: (id: string) => ['records', 'detail', id] as const,
  history: (id: string) => ['records', 'history', id] as const,
  tags: (recordType: RecordType) => ['records', 'tags', recordType] as const,
}

export async function uploadImage(file: File): Promise<{ key: string }> {
  const response = await fetch('/api/images', {
    method: 'POST',
    headers: { 'content-type': file.type, ...devAdminHeaders() },
    body: file,
  })
  if (!response.ok) throw new Error('image upload failed')
  return (await response.json()) as { key: string }
}

function devAdminHeaders(): Record<string, string> | undefined {
  return env.VITE_DEV_ADMIN_ENABLED ? { 'X-Dev-Admin': '1' } : undefined
}

export function useRecords(
  filter: { status?: RecordStatus; parentId?: string; page?: number; pageSize?: number } = {},
  enabled = true,
) {
  const query = new URLSearchParams()
  if (filter.status) query.set('status', filter.status)
  if (filter.parentId) query.set('parentId', filter.parentId)
  if (filter.page) query.set('page', String(filter.page))
  if (filter.pageSize) query.set('pageSize', String(filter.pageSize))
  const suffix = query.size > 0 ? `?${query.toString()}` : ''
  return useQuery({
    queryKey: recordKeys.list(filter),
    enabled,
    queryFn: ({ signal }) =>
      apiFetch(`/records${suffix}`, recordListSchema, {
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
    mutationFn: (input: {
      id?: string
      values: RecordValues
      recordType?: RecordType
      parentId?: string | null
      expectedVersion?: number
    }) =>
      apiFetch(
        input.id ? `/records/${encodeURIComponent(input.id)}` : '/records',
        recordSchema,
        {
          method: input.id ? 'PUT' : 'POST',
          headers: devAdminHeaders(),
          body: JSON.stringify({
            values: input.values,
            recordType: input.recordType,
            parentId: input.parentId,
            expectedVersion: input.expectedVersion,
          }),
        },
      ),
    onSuccess: (saved: CatalogRecord) => {
      queryClient.setQueryData(recordKeys.detail(saved.id), saved)
      void queryClient.invalidateQueries({ queryKey: recordKeys.all })
    },
  })
}

export type RecordStatusAction = 'publish' | 'unpublish' | 'delete' | 'recover'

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

export function useRecordHistory(id: string) {
  return useQuery({
    queryKey: recordKeys.history(id),
    enabled: id !== '',
    queryFn: ({ signal }) =>
      apiFetch(`/records/${encodeURIComponent(id)}/history`, recordHistorySchema, {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}

export function useRestoreRecordVersion() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; version: number }) =>
      apiFetch(
        `/records/${encodeURIComponent(input.id)}/history/${input.version}/restore`,
        recordSchema,
        { method: 'POST', headers: devAdminHeaders() },
      ),
    onSuccess: (saved: CatalogRecord) => {
      queryClient.setQueryData(recordKeys.detail(saved.id), saved)
      void queryClient.invalidateQueries({ queryKey: recordKeys.all })
      void queryClient.invalidateQueries({ queryKey: ['public'] })
    },
  })
}

export function useTagSuggestions(recordType: RecordType, enabled = true) {
  return useQuery({
    queryKey: recordKeys.tags(recordType),
    enabled,
    queryFn: ({ signal }) =>
      apiFetch(`/records/tags?recordType=${recordType}`, tagSuggestionsSchema, {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}
