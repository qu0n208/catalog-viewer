import type { UseQueryResult } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

type QueryStateProps<T> = {
  query: UseQueryResult<T>
  /** Shown when data is present but empty (e.g. an empty list). */
  isEmpty?: (data: T) => boolean
  emptyMessage?: string
  children: (data: T) => ReactNode
}

/**
 * Shared loading / error / empty presentation for queries.
 * Keeps every data-driven screen consistent without repeating branches.
 */
export function QueryState<T>({
  query,
  isEmpty,
  emptyMessage,
  children,
}: QueryStateProps<T>) {
  const { t } = useTranslation()
  if (query.isPending) {
    return (
      <p role="status" className="text-muted-foreground">
        {t('common.loading')}
      </p>
    )
  }
  if (query.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-2">
        {(() => {
          const status = (query.error as { status?: number } | null)?.status
          const message =
            status === 404 ? t('queryState.notFound') :
            status === 401 ? t('queryState.signInRequired') :
            status === 403 ? t('queryState.forbidden') :
            t('queryState.loadFailed')
          return <p className="text-destructive">{message}</p>
        })()}
        <Button type="button" variant="outline" onClick={() => query.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    )
  }
  if (isEmpty?.(query.data)) {
    return <p className="text-muted-foreground">{emptyMessage ?? t('queryState.emptyDefault')}</p>
  }
  return <>{children(query.data)}</>
}
