import { createInstance } from 'i18next'
import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { initReactI18next } from 'react-i18next'

import App from './App'
import { publicListParams } from './features/public/api'
import { headingValue } from './features/public/format'
import {
  publicDetailSchema,
  publicListSchema,
  type ViewerInitialData,
} from './features/public/schema'
import enCatalog from './i18n/locales/en/common.json'
import jaCatalog from './i18n/locales/ja/common.json'
import { localeFromPathname, localizedPath, stripLocalePrefix, type Locale } from './i18n/locale'
import { isImageKey } from './features/records/schema'

export interface ViewerRenderResult {
  status: number
  locale: Locale
  title: string
  description: string
  /** Canonical path (no query); serve-web makes it absolute. */
  canonicalPath: string
  /** Search inflow off (or 404): emit noindex. */
  noindex: boolean
  ogType: 'website' | 'article'
  /** First record image path for og:image; absent = no image meta. */
  ogImagePath?: string
  appHtml: string
  initialData: ViewerInitialData
}

const catalogs = { ja: jaCatalog, en: enCatalog }

/** Viewer paths rendered by SSR; everything else stays an SPA route. */
export function viewerRoute(pathname: string): { kind: 'list' } | { kind: 'detail'; id: string } | null {
  const bare = stripLocalePrefix(pathname.split('?')[0] ?? pathname)
  if (bare === '/') return { kind: 'list' }
  const match = /^\/records\/([^/]+)$/.exec(bare)
  if (match?.[1]) return { kind: 'detail', id: decodeURIComponent(match[1]) }
  return null
}

async function renderApp(
  pathname: string,
  locale: Locale,
  initialData: ViewerInitialData,
): Promise<string> {
  // Per-request instance: concurrent requests must not share language state.
  const instance = createInstance()
  await instance.use(initReactI18next).init({
    lng: locale,
    fallbackLng: 'ja',
    supportedLngs: ['ja', 'en'],
    ns: ['common'],
    defaultNS: 'common',
    resources: {
      ja: { common: catalogs.ja },
      en: { common: catalogs.en },
    },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  })
  return renderToString(
    <StrictMode>
      <App location={pathname} initialViewerData={initialData} i18n={instance} />
    </StrictMode>,
  )
}

/**
 * Render a viewer page to HTML. `fetchPublic` returns the API JSON for
 * `/public/records` or `/public/records/{id}` (null on 404), keeping
 * this module free of upstream/transport concerns.
 */
export async function renderViewer(
  pathname: string,
  fetchPublic: (apiPath: string) => Promise<unknown | null>,
): Promise<ViewerRenderResult | null> {
  const route = viewerRoute(pathname)
  if (!route) return null
  const locale = localeFromPathname(pathname.split('?')[0] ?? pathname)

  if (route.kind === 'list') {
    const params = publicListParams(
      new URLSearchParams(pathname.split('?')[1] ?? ''),
    ).toString()
    const data = publicListSchema.parse(
      await fetchPublic(`/public/records${params ? `?${params}` : ''}`),
    )
    const initialData: ViewerInitialData = { kind: 'list', data }
    return {
      status: 200,
      locale,
      title: data.site.name || data.parentLabel,
      description: data.site.description,
      canonicalPath: localizedPath('/', locale),
      noindex: !data.site.searchInflow,
      ogType: 'website',
      appHtml: await renderApp(pathname, locale, initialData),
      initialData,
    }
  }

  const raw = await fetchPublic(`/public/records/${encodeURIComponent(route.id)}`)
  if (raw === null) {
    // Draft/unpublished/deleted/missing are indistinguishable: 404.
    const initialData: ViewerInitialData = { kind: 'notFound' }
    const appHtml = await renderApp(pathname, locale, initialData)
    return {
      status: 404,
      locale,
      title: catalogs[locale].notFound.title,
      description: '',
      canonicalPath: pathname.split('?')[0] ?? pathname,
      noindex: true,
      ogType: 'website',
      appHtml,
      initialData,
    }
  }
  const data = publicDetailSchema.parse(raw)
  const heading = headingValue(data.fields, data.record)
  const ogImageKey = data.fields
    .filter((field) => field.type === 'image')
    .flatMap((field) => {
      const value = data.record.values[field.id]
      return Array.isArray(value)
        ? value.filter(
            (image): image is { key: string; alt: string } =>
              typeof image === 'object' && image !== null && 'key' in image && isImageKey(image.key),
          )
        : []
    })[0]?.key
  const siteName = data.site.name || data.parentLabel
  const initialData: ViewerInitialData = { kind: 'detail', data }
  return {
    status: 200,
    locale,
    title: siteName ? `${heading} | ${siteName}` : heading,
    description: data.site.description,
    canonicalPath: localizedPath(`/records/${encodeURIComponent(data.record.id)}`, locale),
    noindex: !data.site.searchInflow,
    ogType: 'article',
    ...(ogImageKey
      ? { ogImagePath: `/api/images/${encodeURIComponent(ogImageKey)}` }
      : {}),
    appHtml: await renderApp(pathname, locale, initialData),
    initialData,
  }
}
