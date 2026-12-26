import { Suspense } from 'react'
import type { RouteObject } from 'react-router'

import { Layout } from '@/components/layout'
import { LoadingFallback } from '@/components/loading-fallback'
import { RequireAuth } from '@/features/auth/auth'
import {
  AboutPage,
  DefinitionPage,
  ItemDetailPage,
  ItemListPage,
  ItemNewPage,
  LoginPage,
  NotFoundPage,
  RecordEditPage,
  RecordListPage,
  RecordNewPage,
  UsersPage,
} from '@/pages/lazy-pages'
import { PublicDetailPage, PublicListPage } from '@/pages/public/records'

function withSuspense(element: React.ReactNode) {
  return <Suspense fallback={<LoadingFallback />}>{element}</Suspense>
}

// One route tree, mounted twice: unprefixed for the default locale
// (ja) and under /en for English. Layout derives the locale from the
// pathname, so both mounts share every page component.
function pageRoutes(): RouteObject[] {
  return [
    { index: true, element: <PublicListPage /> },
    { path: 'records/:id', element: <PublicDetailPage /> },
    { path: 'about', element: withSuspense(<AboutPage />) },
    { path: 'items', element: withSuspense(<ItemListPage />) },
    { path: 'login', element: withSuspense(<LoginPage />) },
    {
      element: <RequireAuth />,
      children: [
        { path: 'items/new', element: withSuspense(<ItemNewPage />) },
        { path: 'admin/definition', element: withSuspense(<DefinitionPage />) },
        { path: 'admin/records', element: withSuspense(<RecordListPage />) },
        { path: 'admin/records/new', element: withSuspense(<RecordNewPage />) },
        { path: 'admin/records/:id', element: withSuspense(<RecordEditPage />) },
        { path: 'admin/users', element: withSuspense(<UsersPage />) },
      ],
    },
    { path: 'items/:id', element: withSuspense(<ItemDetailPage />) },
    { path: '*', element: withSuspense(<NotFoundPage />) },
  ]
}

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [...pageRoutes(), { path: 'en', children: pageRoutes() }],
  },
]
