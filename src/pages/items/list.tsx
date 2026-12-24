import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { QueryState } from '@/components/query-state'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useItems } from '@/features/items/api'
import { useListParams } from '@/hooks/use-list-params'
import { localizedPath } from '@/i18n/locale'
import { useLocale } from '@/i18n/use-locale'

function ItemListPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { params, update } = useListParams('createdAt-desc', ['createdAt-desc', 'createdAt-asc', 'title-asc', 'title-desc'])
  const [keyword, setKeyword] = useState(params.q)
  // Debounce search input so typing does not fire a request per keystroke.
  useEffect(() => {
    if (keyword === params.q) return
    const timer = setTimeout(() => update({ q: keyword, page: 1 }, { replace: true }), 300)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword])
  const query = useItems(params)
  const totalPages = query.data ? Math.max(1, Math.ceil(query.data.total / params.pageSize)) : 1
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">{t('items.title')}</h1>
        <Button asChild><Link to={localizedPath('/items/new', locale)}>{t('items.newItem')}</Link></Button>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="search">{t('items.search')}</Label>
          <Input id="search" value={keyword} placeholder={t('items.keywordPlaceholder')}
            onChange={(e) => setKeyword(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="sort">{t('items.sort')}</Label>
          <select id="sort" value={params.sort} className="h-9 rounded-md border bg-transparent px-3 text-sm"
            onChange={(e) => update({ sort: e.target.value, page: 1 })}>
            <option value="createdAt-desc">{t('items.sortNewest')}</option>
            <option value="createdAt-asc">{t('items.sortOldest')}</option>
            <option value="title-asc">{t('items.sortTitleAsc')}</option>
            <option value="title-desc">{t('items.sortTitleDesc')}</option>
          </select>
        </div>
      </div>
      <QueryState query={query} isEmpty={(d) => d.items.length === 0} emptyMessage={t('items.empty')}>
        {(data) => (
          <>
            <p className="text-sm text-muted-foreground">{t('items.total', { count: data.total })}</p>
            <ul className="flex flex-col gap-3">
              {data.items.map((item) => (
                <li key={item.id}><Card><CardHeader>
                  <CardTitle><Link to={localizedPath(`/items/${item.id}`, locale)} className="hover:underline">{item.title}</Link></CardTitle>
                  <CardDescription>{item.description}</CardDescription>
                </CardHeader></Card></li>
              ))}
            </ul>
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" disabled={params.page <= 1}
                onClick={() => update({ page: params.page - 1 })}>{t('items.previous')}</Button>
              <span className="text-sm">{t('items.page', { page: params.page, total: totalPages })}</span>
              <Button type="button" variant="outline" disabled={params.page >= totalPages}
                onClick={() => update({ page: params.page + 1 })}>{t('items.next')}</Button>
            </div>
          </>
        )}
      </QueryState>
    </div>
  )
}
export default ItemListPage
