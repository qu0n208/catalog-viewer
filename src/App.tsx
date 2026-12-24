import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router'

import { ErrorBoundary } from '@/components/error-boundary'
import { ToastProvider } from '@/components/toast'
import { AuthProvider } from '@/features/auth/auth'
import { queryClient } from '@/lib/query-client'
import { router } from '@/router'

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary><ToastProvider><AuthProvider><RouterProvider router={router} /></AuthProvider></ToastProvider></ErrorBoundary>
    </QueryClientProvider>
  )
}

export default App
