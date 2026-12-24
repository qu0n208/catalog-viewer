import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'

import { initI18n, setLocale } from '@/i18n/i18n'
import { server } from '@/mocks/server'

configure({ asyncUtilTimeout: 5000 })
beforeAll(async () => {
  // Components assume the default (ja) catalog is loaded, as main.tsx
  // guarantees in the browser; English loads lazily via Layout.
  await initI18n('ja')
  server.listen()
})
afterEach(async () => {
  cleanup()
  server.resetHandlers()
  await setLocale('ja')
  document.documentElement.lang = 'ja'
  try { localStorage.clear() } catch { /* storage unavailable */ }
})
afterAll(() => server.close())
