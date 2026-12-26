import { QueryClientProvider } from '@tanstack/react-query'
import type { i18n as I18nInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import {
  RouterProvider,
  StaticRouter,
  useRoutes,
  type createBrowserRouter,
} from 'react-router'

import { ErrorBoundary } from '@/components/error-boundary'
import { ToastProvider } from '@/components/toast'
import { AuthProvider } from '@/features/auth/auth'
import type { ViewerInitialData } from '@/features/public/schema'
import { ViewerDataContext } from '@/features/public/viewer-context'
import { createQueryClient, queryClient } from '@/lib/query-client'
import { routes } from '@/router'

function RoutesRenderer() {
  return useRoutes(routes)
}

export interface AppProps {
  /** Browser router on the client; omitted for SSR. */
  router?: ReturnType<typeof createBrowserRouter>
  /** Request pathname for SSR (StaticRouter). */
  location?: string
  /** Viewer data fetched by SSR, embedded for hydration. */
  initialViewerData?: ViewerInitialData | null
  /** Per-request i18n instance for SSR; the global one is used otherwise. */
  i18n?: I18nInstance
}

function App({ router, location, initialViewerData = null, i18n }: AppProps) {
  const tree = (
    <QueryClientProvider client={location ? createQueryClient() : queryClient}>
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <ViewerDataContext.Provider value={initialViewerData}>
              {router ? (
                <RouterProvider router={router} />
              ) : (
                <StaticRouter location={location ?? '/'}>
                  <RoutesRenderer />
                </StaticRouter>
              )}
            </ViewerDataContext.Provider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </QueryClientProvider>
  )
  return i18n ? <I18nextProvider i18n={i18n}>{tree}</I18nextProvider> : tree
}

export default App
