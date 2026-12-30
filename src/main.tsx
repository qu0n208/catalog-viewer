import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import './index.css'
import App from './App.tsx'
import type { ViewerInitialData } from './features/public/schema.ts'
import { i18next, initI18n } from './i18n/i18n.ts'
import { localeFromPathname, storedLocale } from './i18n/locale.ts'
import { routes } from './router.tsx'

// Apply the saved/OS theme before first render to avoid a flash.
// (An inline script in index.html would be earlier but is blocked by the
// production CSP script-src 'self'.)
try {
  const saved = localStorage.getItem('theme')
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', saved ? saved === 'dark' : prefersDark)
} catch { /* storage unavailable */ }

// A stored locale preference redirects only at the root path; deep
// links always keep the locale encoded in their URL. SSR already
// rendered the requested locale, so only redirect without SSR data.
const ssrDataElement = document.getElementById('viewer-data')
if (!ssrDataElement && window.location.pathname === '/' && storedLocale() === 'en') {
  window.history.replaceState(
    null,
    '',
    '/en' + window.location.search + window.location.hash,
  )
}

function readViewerInitialData(): ViewerInitialData | null {
  if (!ssrDataElement?.textContent) return null
  try {
    return JSON.parse(ssrDataElement.textContent) as ViewerInitialData
  } catch {
    return null
  }
}

async function bootstrap() {
  const locale = localeFromPathname(window.location.pathname)
  try {
    // Load the starting catalog before first render so translation
    // keys never flash; other locales load lazily on switch.
    await initI18n(locale)
  } catch (error) {
    console.error('Failed to initialize i18n:', error)
  }
  document.documentElement.lang = locale
  document.documentElement.dir = i18next.dir(locale)
  const rootElement = document.getElementById('root')!
  const app = (
    <StrictMode>
      <App
        router={createBrowserRouter(routes)}
        initialViewerData={readViewerInitialData()}
      />
    </StrictMode>
  )
  // Hydrate SSR markup when present; otherwise render as an SPA.
  if (rootElement.hasChildNodes()) {
    hydrateRoot(rootElement, app)
  } else {
    createRoot(rootElement).render(app)
  }
}

void bootstrap()
