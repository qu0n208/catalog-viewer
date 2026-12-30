import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'

import { apiFetch } from '@/lib/api'
import { env } from '@/lib/env'

import {
  definitionResponseSchema,
  type DefinitionDocument,
  type DefinitionResponse,
} from './schema'

export const definitionKeys = {
  all: ['definition'] as const,
}

const devAdminHeaders = () =>
  env.VITE_DEV_ADMIN_ENABLED ? { 'X-Dev-Admin': '1' } : undefined

export function useDefinition() {
  return useQuery({
    queryKey: definitionKeys.all,
    queryFn: ({ signal }) =>
      apiFetch('/definition', definitionResponseSchema, {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}

export function useSaveDefinition() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      expectedVersion: number
      document: DefinitionDocument
      confirmWarnings?: boolean
    }) =>
      apiFetch('/definition', definitionResponseSchema, {
        method: 'PUT',
        headers: devAdminHeaders(),
        body: JSON.stringify(input),
      }),
    onSuccess: (saved: DefinitionResponse) => {
      queryClient.setQueryData(definitionKeys.all, saved)
    },
  })
}

export function useExportDefinition() {
  return useMutation({
    mutationFn: () =>
      apiFetch('/definition/export', definitionResponseSchema, {
        headers: devAdminHeaders(),
      }),
  })
}

export function useImportDefinition() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      expectedVersion: number
      document: DefinitionDocument
      confirmWarnings?: boolean
    }) =>
      apiFetch('/definition/import', definitionResponseSchema, {
        method: 'POST',
        headers: devAdminHeaders(),
        body: JSON.stringify(input),
      }),
    onSuccess: (saved: DefinitionResponse) => {
      queryClient.setQueryData(definitionKeys.all, saved)
      void queryClient.invalidateQueries({ queryKey: ['definition-history'] })
    },
  })
}

const definitionHistorySchema = z.object({
  versions: z.array(
    z.object({
      version: z.number().int(),
      createdBy: z.string(),
      createdAt: z.string(),
    }),
  ),
})
export type DefinitionHistory = z.infer<typeof definitionHistorySchema>

export function useDefinitionHistory() {
  return useQuery({
    queryKey: ['definition-history'] as const,
    queryFn: ({ signal }) =>
      apiFetch('/definition/history', definitionHistorySchema, {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}

export function useRestoreDefinition() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: {
      version: number
      expectedVersion: number
      confirmWarnings?: boolean
    }) =>
      apiFetch(
        `/definition/history/${input.version}/restore`,
        definitionResponseSchema,
        {
          method: 'POST',
          headers: devAdminHeaders(),
          body: JSON.stringify({
            expectedVersion: input.expectedVersion,
            confirmWarnings: input.confirmWarnings,
          }),
        },
      ),
    onSuccess: (saved: DefinitionResponse) => {
      queryClient.setQueryData(definitionKeys.all, saved)
      void queryClient.invalidateQueries({ queryKey: ['definition-history'] })
    },
  })
}
