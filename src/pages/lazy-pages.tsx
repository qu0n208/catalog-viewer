import { lazy } from 'react'

export const HomePage = lazy(() => import('@/pages/home'))
export const AboutPage = lazy(() => import('@/pages/about'))
export const NotFoundPage = lazy(() => import('@/pages/not-found'))
export const ItemListPage = lazy(() => import('@/pages/items/list'))
export const ItemDetailPage = lazy(() => import('@/pages/items/detail'))
export const ItemNewPage = lazy(() => import('@/pages/items/new'))
export const LoginPage = lazy(() => import('@/pages/login'))
export const DefinitionPage = lazy(() => import('@/pages/admin/definition'))
