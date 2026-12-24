/**
 * Locale routing rules. Japanese is the default locale and has no URL
 * prefix (`/items`); every other locale is prefixed (`/en/items`).
 * The URL is the source of truth for the active locale so links are
 * shareable; the stored preference only redirects at the root path.
 */
export type Locale = 'ja' | 'en'

export const DEFAULT_LOCALE: Locale = 'ja'
export const SUPPORTED_LOCALES: readonly Locale[] = ['ja', 'en']
export const LOCALE_STORAGE_KEY = 'locale'

export function isSupportedLocale(value: string | null | undefined): value is Locale {
  return value === 'ja' || value === 'en'
}

/** Locale encoded in a pathname: `/en/...` is English, everything else ja. */
export function localeFromPathname(pathname: string): Locale {
  return pathname === '/en' || pathname.startsWith('/en/') ? 'en' : DEFAULT_LOCALE
}

/** Path with any locale prefix removed (`/en/items` -> `/items`, `/en` -> `/`). */
export function stripLocalePrefix(pathname: string): string {
  if (pathname === '/en') return '/'
  if (pathname.startsWith('/en/')) return pathname.slice('/en'.length)
  return pathname
}

/** Prefix an unprefixed app path for a locale (`/items` + en -> `/en/items`). */
export function localizedPath(path: string, locale: Locale): string {
  const bare = stripLocalePrefix(path)
  if (locale === DEFAULT_LOCALE) return bare
  return bare === '/' ? `/${locale}` : `/${locale}${bare}`
}

/** Same page in another locale, for the language switcher. */
export function switchLocalePath(pathname: string, locale: Locale): string {
  return localizedPath(pathname, locale)
}

export function storedLocale(): Locale | null {
  try {
    const value = localStorage.getItem(LOCALE_STORAGE_KEY)
    return isSupportedLocale(value) ? value : null
  } catch {
    return null
  }
}

export function storeLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch {
    /* storage unavailable */
  }
}
