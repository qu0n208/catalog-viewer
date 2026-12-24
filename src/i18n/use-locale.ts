import { useLocation } from 'react-router'

import { localeFromPathname, type Locale } from './locale'

/** Active locale derived from the URL (the source of truth). */
export function useLocale(): Locale {
  return localeFromPathname(useLocation().pathname)
}
