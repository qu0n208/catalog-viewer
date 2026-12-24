import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { i18next, initI18n } from './i18n/i18n.ts'
import { localeFromPathname, storedLocale } from './i18n/locale.ts'

// Apply the saved/OS theme before first render to avoid a flash.
// (An inline script in index.html would be earlier but is blocked by the
// production CSP script-src 'self'.)
try {
  const saved = localStorage.getItem('theme')
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  document.documentElement.classList.toggle('dark', saved ? saved === 'dark' : prefersDark)
} catch { /* storage unavailable */ }

// A stored locale preference redirects only at the root path; deep
// links always keep the locale encoded in their URL.
if (window.location.pathname === '/' && storedLocale() === 'en') {
  window.history.replaceState(
    null,
    '',
    '/en' + window.location.search + window.location.hash,
  )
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
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
