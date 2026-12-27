import { useLocation, useParams, useSearchParams } from 'react-router'

import { QueryState } from '@/components/query-state'
import { usePublicRecord, usePublicRecords } from '@/features/public/api'
import { PublicDetailView, PublicListView } from '@/features/public/public-views'
import { useViewerInitialData } from '@/features/public/viewer-context'
import { localeFromPathname } from '@/i18n/locale'
import NotFoundPage from '@/pages/not-found'

export function PublicListPage() {
  const location = useLocation()
  const locale = localeFromPathname(location.pathname)
  const [searchParams] = useSearchParams()
  const initial = useViewerInitialData()
  const initialList = initial?.kind === 'list' ? initial.data : null
  const query = usePublicRecords(initialList === null, searchParams)
  if (initialList) {
    return <PublicListView data={initialList} locale={locale} search={searchParams} />
  }
  return (
    <QueryState query={query}>
      {(data) => <PublicListView data={data} locale={locale} search={searchParams} />}
    </QueryState>
  )
}

export function PublicDetailPage() {
  const location = useLocation()
  const locale = localeFromPathname(location.pathname)
  const { id } = useParams()
  const initial = useViewerInitialData()
  const initialDetail =
    initial?.kind === 'detail' && initial.data.record.id === id ? initial.data : null
  const query = usePublicRecord(id ?? '', initialDetail === null && initial?.kind !== 'notFound')
  if (initial?.kind === 'notFound') return <NotFoundPage />
  if (initialDetail) return <PublicDetailView data={initialDetail} locale={locale} />
  return (
    <QueryState query={query}>
      {(data) => <PublicDetailView data={data} locale={locale} />}
    </QueryState>
  )
}
