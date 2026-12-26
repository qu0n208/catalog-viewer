import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { ErrorBoundary } from '@/components/error-boundary'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/features/auth/auth-context'
import { i18next, setLocale } from '@/i18n/i18n'
import {
  localeFromPathname,
  localizedPath,
  storeLocale,
  SUPPORTED_LOCALES,
  switchLocalePath,
  type Locale,
} from '@/i18n/locale'
import { cn } from '@/lib/utils'

const navItems = [
  { to: '/', labelKey: 'layout.home' },
  { to: '/about', labelKey: 'layout.about' },
  { to: '/items', labelKey: 'layout.items' },
  { to: '/admin/definition', labelKey: 'layout.definition' },
  { to: '/admin/records', labelKey: 'layout.records' },
  { to: '/admin/users', labelKey: 'layout.users' },
] as const

// Language names are shown in their own language, not translated.
const localeLabels: Record<Locale, string> = { ja: '日本語', en: 'English' }

function Layout() {
  const { t } = useTranslation()
  const { user, signOut } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const locale = localeFromPathname(location.pathname)
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'))

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try { localStorage.setItem('theme', dark ? 'dark' : 'light') } catch { /* storage unavailable */ }
  }, [dark])

  // The URL locale drives the UI language, <html lang/dir>, and the
  // stored preference (which only redirects at the root path).
  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = i18next.dir(locale)
    storeLocale(locale)
    // On catalog load failure keep showing the current language;
    // switching again retries (the failed load is not cached).
    setLocale(locale).catch((error: unknown) => {
      console.error(`Failed to load the ${locale} catalog:`, error)
    })
  }, [locale])

  const toggleDark = () => setDark((current) => !current)

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-6">
          <span className="font-semibold">frontend-app-template</span>
          <nav className="flex items-center gap-4" aria-label={t('layout.navLabel')}>
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={localizedPath(item.to, locale)}
                end={item.to === '/'}
                className={({ isActive }) =>
                  cn(
                    'text-sm text-muted-foreground transition-colors hover:text-foreground',
                    isActive && 'font-medium text-foreground',
                  )
                }
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label={t('layout.language')}>
              {SUPPORTED_LOCALES.map((candidate) => (
                <Button
                  key={candidate}
                  type="button"
                  variant={candidate === locale ? 'secondary' : 'ghost'}
                  size="sm"
                  aria-pressed={candidate === locale}
                  onClick={() =>
                    void navigate(
                      switchLocalePath(location.pathname, candidate) +
                        location.search +
                        location.hash,
                    )
                  }
                >
                  {localeLabels[candidate]}
                </Button>
              ))}
            </div>
            {user ? (
              <>
                <span className="text-sm text-muted-foreground">{user.name}</span>
                <Button type="button" variant="ghost" size="sm" onClick={signOut}>{t('layout.signOut')}</Button>
              </>
            ) : (
              <Button asChild variant="ghost" size="sm"><Link to={localizedPath('/login', locale)}>{t('layout.signIn')}</Link></Button>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleDark}
            aria-label={t('layout.toggleDarkMode')}
            aria-pressed={dark}
          >
            {dark ? <Sun /> : <Moon />}
          </Button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
        <ErrorBoundary resetKey={location.pathname}><Outlet /></ErrorBoundary>
      </main>
      <footer className="border-t py-6">
        <p className="mx-auto w-full max-w-5xl px-6 text-sm text-muted-foreground">
          {t('layout.footer')}
        </p>
      </footer>
    </div>
  )
}

export { Layout }
