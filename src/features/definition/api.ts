import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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

export function useDefinition() {
  return useQuery({
    queryKey: definitionKeys.all,
    queryFn: ({ signal }) => apiFetch('/definition', definitionResponseSchema, { signal }),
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
        headers: env.VITE_DEV_ADMIN_ENABLED ? { 'X-Dev-Admin': '1' } : undefined,
        body: JSON.stringify(input),
      }),
    onSuccess: (saved: DefinitionResponse) => {
      queryClient.setQueryData(definitionKeys.all, saved)
    },
  })
}
