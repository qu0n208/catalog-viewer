import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'

import { QueryState } from '@/components/query-state'
import { useItem } from '@/features/items/api'
import { localizedPath } from '@/i18n/locale'
import { useLocale } from '@/i18n/use-locale'
import { formatDateTime, formatRelativeTime } from '@/lib/format'

function ItemDetailPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { id = '' } = useParams()
  const query = useItem(id)
  return (
    <div className="flex flex-col gap-6">
      <Link to={localizedPath('/items', locale)} className="text-sm text-muted-foreground hover:underline">
        {t('items.backToItems')}
      </Link>
      <QueryState query={query}>
        {(item) => (
          <article className="flex flex-col gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">{item.title}</h1>
            <p className="text-muted-foreground">{item.description}</p>
            <p className="text-sm text-muted-foreground">
              {t('items.created', { date: formatDateTime(item.createdAt, locale) })}
              {' ('}
              {formatRelativeTime(item.createdAt, locale)}
              {')'}
            </p>
          </article>
        )}
      </QueryState>
    </div>
  )
}

export default ItemDetailPage
