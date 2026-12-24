import { createContext, useContext } from 'react'

export type User = { id: string; name: string }
export type AuthState = {
  user: User | null
  signIn: (name: string) => void
  signOut: () => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
