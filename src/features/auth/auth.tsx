import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { z } from 'zod'

import { AuthContext, useAuth, type AuthState, type User } from '@/features/auth/auth-context'
import { localeFromPathname, localizedPath } from '@/i18n/locale'
import { apiFetch } from '@/lib/api'
import { env } from '@/lib/env'

const meSchema = z.object({
  id: z.string(),
  role: z.enum(['admin', 'editor']),
  email: z.string().optional(),
})

/**
 * Session state from the API (`GET /auth/me`). Sign-in starts the OIDC
 * flow on the API; authorization is always enforced server-side, this
 * provider only controls display.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    apiFetch('/auth/me', meSchema, {
      headers: env.VITE_DEV_ADMIN_ENABLED ? { 'X-Dev-Admin': '1' } : undefined,
    })
      .then((me) => {
        if (!cancelled) {
          setUser({ id: me.id, name: me.email ?? me.id, role: me.role, email: me.email })
        }
      })
      .catch(() => {
        if (!cancelled) setUser(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const signIn = useCallback((returnTo = '/admin/records') => {
    window.location.assign(
      `${env.VITE_API_BASE_URL}/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
    )
  }, [])

  const signOut = useCallback(() => {
    void apiFetch('/auth/logout', z.object({ ok: z.boolean() }), { method: 'POST' })
      .catch(() => undefined)
      .finally(() => setUser(null))
  }, [])

  const value: AuthState = { user, loading, signIn, signOut }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/** Route guard: redirects unauthenticated users to /login, preserving the
 * intended destination in location state so login can return there. */
export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return null
  if (!user) {
    const loginPath = localizedPath('/login', localeFromPathname(location.pathname))
    return <Navigate to={loginPath} replace state={{ from: location.pathname + location.search }} />
  }
  return <Outlet />
}
