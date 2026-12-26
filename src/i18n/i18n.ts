import i18next, { type i18n as I18nInstance } from 'i18next'
import { initReactI18next } from 'react-i18next'

import { DEFAULT_LOCALE, type Locale } from './locale'

type CatalogLoader = () => Promise<{ default: Record<string, unknown> }>

/**
 * Catalogs are loaded lazily per locale via dynamic import, so the
 * initial bundle only contains the locale actually being viewed
 * (plus i18next itself). Adding a locale means adding one loader
 * entry here and a matching catalog directory; see README.
 */
const catalogLoaders: Record<Locale, CatalogLoader> = {
  ja: () => import('./locales/ja/common.json'),
  en: () => import('./locales/en/common.json'),
}

/**
 * Locale switching with two guards:
 * - Only the latest setLocale request may change the language, so a
 *   slow catalog load cannot overwrite a newer switch and desync the
 *   display language from the URL locale. Applies are serialized so
 *   an in-flight changeLanguage cannot finish after a newer one, but
 *   a superseded request leaves the queue without waiting for its
 *   catalog load, so a slow or hung load cannot block a newer switch.
 * - A failed catalog load is evicted from the cache, so switching
 *   again retries instead of reusing the rejected promise forever
 *   (e.g. a chunk 404 right after a deploy).
 */
export function createLocaleSwitcher(
  instance: Pick<
    I18nInstance,
    'hasResourceBundle' | 'addResourceBundle' | 'changeLanguage' | 'language'
  >,
  loaders: Record<Locale, CatalogLoader>,
) {
  const loading = new Map<Locale, Promise<void>>()
  let latestRequest = 0
  let applyQueue: Promise<void> = Promise.resolve()
  let supersedePending: (() => void) | null = null

  function ensureLocaleLoaded(locale: Locale): Promise<void> {
    if (instance.hasResourceBundle(locale, 'common')) return Promise.resolve()
    let pending = loading.get(locale)
    if (!pending) {
      pending = loaders[locale]().then((catalog) => {
        instance.addResourceBundle(locale, 'common', catalog.default, true, true)
      })
      loading.set(locale, pending)
      pending.catch(() => {
        if (loading.get(locale) === pending) loading.delete(locale)
      })
    }
    return pending
  }

  /** Load the locale's catalog (if needed) and make it active. */
  function setLocale(locale: Locale): Promise<void> {
    const request = ++latestRequest
    // Release the previous request from the queue if it is still
    // waiting on its catalog load; only the latest request waits.
    supersedePending?.()
    const superseded = new Promise<void>((resolve) => {
      supersedePending = resolve
    })
    const loaded = ensureLocaleLoaded(locale)
    const applied = applyQueue.then(async () => {
      await Promise.race([loaded, superseded])
      if (request !== latestRequest) return
      if (instance.language !== locale) {
        await instance.changeLanguage(locale)
      }
    })
    // A failed switch must not block later ones; the caller still
    // sees the rejection through `applied`.
    applyQueue = applied.catch(() => {})
    return applied
  }

  return { ensureLocaleLoaded, setLocale }
}

const switcher = createLocaleSwitcher(i18next, catalogLoaders)

export const ensureLocaleLoaded = switcher.ensureLocaleLoaded
export const setLocale = switcher.setLocale

let initialized: Promise<void> | null = null

/**
 * Initialize i18next and load the starting locale before first render
 * (called from main.tsx) so no translation keys flash on screen.
 */
export function initI18n(locale: Locale = DEFAULT_LOCALE): Promise<void> {
  if (!initialized) {
    initialized = (async () => {
      await i18next.use(initReactI18next).init({
        lng: locale,
        fallbackLng: DEFAULT_LOCALE,
        supportedLngs: ['ja', 'en'],
        ns: ['common'],
        defaultNS: 'common',
        resources: {},
        interpolation: { escapeValue: false },
        react: { useSuspense: false },
      })
      await setLocale(locale)
    })()
  } else {
    initialized = initialized.then(() => setLocale(locale))
  }
  // Do not cache a failed initialization; a later call may retry.
  initialized.catch(() => {
    initialized = null
  })
  return initialized
}

export { i18next }
