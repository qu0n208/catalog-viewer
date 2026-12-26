import { createContext, useContext } from 'react'

export type User = { id: string; name: string; role: 'admin' | 'editor'; email?: string }
export type AuthState = {
  user: User | null
  loading: boolean
  signIn: (returnTo?: string) => void
  signOut: () => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
