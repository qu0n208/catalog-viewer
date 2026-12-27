import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'

import { apiFetch } from '@/lib/api'
import { env } from '@/lib/env'

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  role: z.enum(['admin', 'editor']),
  status: z.enum(['invited', 'active', 'disabled']),
  inviteExpiresAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type ManagedUser = z.infer<typeof userSchema>

function devAdminHeaders(): Record<string, string> | undefined {
  return env.VITE_DEV_ADMIN_ENABLED ? { 'X-Dev-Admin': '1' } : undefined
}

export function useUsers() {
  return useQuery({
    queryKey: ['users'],
    queryFn: ({ signal }) =>
      apiFetch('/users', z.object({ users: z.array(userSchema) }), {
        signal,
        headers: devAdminHeaders(),
      }),
  })
}

export function useInviteUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { email: string; role: 'admin' | 'editor' }) =>
      apiFetch('/users/invitations', userSchema, {
        method: 'POST',
        headers: devAdminHeaders(),
        body: JSON.stringify(input),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  })
}

export function useUpdateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { id: string; role?: 'admin' | 'editor'; disabled?: boolean }) =>
      apiFetch(`/users/${input.id}`, userSchema, {
        method: 'PATCH',
        headers: devAdminHeaders(),
        body: JSON.stringify({ role: input.role, disabled: input.disabled }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  })
}
