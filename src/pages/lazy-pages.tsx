import { lazy } from 'react'

export const AboutPage = lazy(() => import('@/pages/about'))
export const NotFoundPage = lazy(() => import('@/pages/not-found'))
export const LoginPage = lazy(() => import('@/pages/login'))
export const DefinitionPage = lazy(() => import('@/pages/admin/definition'))
export const RecordListPage = lazy(() =>
  import('@/pages/admin/records').then((m) => ({ default: m.RecordListPage })),
)
export const RecordNewPage = lazy(() =>
  import('@/pages/admin/records').then((m) => ({ default: m.RecordNewPage })),
)
export const RecordEditPage = lazy(() =>
  import('@/pages/admin/records').then((m) => ({ default: m.RecordEditPage })),
)
export const UsersPage = lazy(() =>
  import('@/pages/admin/users').then((m) => ({ default: m.UsersPage })),
)
