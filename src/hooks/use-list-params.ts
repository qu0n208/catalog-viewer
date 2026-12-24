import { useSearchParams } from 'react-router'

export type ListParams = { q: string; sort: string; page: number; pageSize: number }

/** List state (search / sort / paging) synchronized with URL query parameters,
 * so views are shareable and survive reloads. Filter fields specific to a
 * feature can be added the same way.
 * `allowedSorts` validates the sort value so arbitrary strings from the URL
 * are never forwarded to the API. History policy: typing (search) replaces
 * the entry; discrete changes (sort / paging) push a new entry so the back
 * button restores the previous view. */
export function useListParams(defaultSort = 'createdAt-desc', allowedSorts?: readonly string[]) {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawSort = searchParams.get('sort') ?? defaultSort
  const params: ListParams = {
    q: searchParams.get('q') ?? '',
    sort: !allowedSorts || allowedSorts.includes(rawSort) ? rawSort : defaultSort,
    page: Math.max(1, Number(searchParams.get('page')) || 1),
    pageSize: Math.min(100, Math.max(1, Number(searchParams.get('pageSize')) || 10)),
  }
  const update = (patch: Partial<ListParams>, options?: { replace?: boolean }) => {
    const next = { ...params, ...patch }
    const sp = new URLSearchParams()
    if (next.q) sp.set('q', next.q)
    if (next.sort !== defaultSort) sp.set('sort', next.sort)
    if (next.page > 1) sp.set('page', String(next.page))
    if (next.pageSize !== 10) sp.set('pageSize', String(next.pageSize))
    setSearchParams(sp, { replace: options?.replace ?? false })
  }
  return { params, update }
}

export function toQueryString(params: ListParams): string {
  const sp = new URLSearchParams({ sort: params.sort, page: String(params.page), pageSize: String(params.pageSize) })
  if (params.q) sp.set('q', params.q)
  return sp.toString()
}
