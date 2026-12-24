import { useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'

import { AuthContext, useAuth, type AuthState, type User } from '@/features/auth/auth-context'
import { localeFromPathname, localizedPath } from '@/i18n/locale'

/**
 * Mock authentication pattern. The real mechanism (OIDC, session cookie,
 * etc.) is decided per application; replace signIn/signOut and the initial
 * user resolution with the real provider, keeping this interface.
 * NOTE: a client-side guard only controls display. Authorization must
 * always be enforced by the API.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const value: AuthState = {
    user,
    signIn: (name) => {
      if (import.meta.env.PROD) {
        // Guard against shipping the mock: in production builds the mock
        // sign-in is disabled until replaced with a real provider.
        console.error('Mock authentication is disabled in production builds. Replace it with a real provider.')
        return
      }
      setUser({ id: 'mock-user', name })
    },
    signOut: () => setUser(null),
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

/** Route guard: redirects unauthenticated users to /login, preserving the
 * intended destination in location state so login can return there. */
export function RequireAuth() {
  const { user } = useAuth()
  const location = useLocation()
  if (!user) {
    const loginPath = localizedPath('/login', localeFromPathname(location.pathname))
    return <Navigate to={loginPath} replace state={{ from: location.pathname + location.search }} />
  }
  return <Outlet />
}
