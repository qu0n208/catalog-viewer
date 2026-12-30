import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { QueryState } from '@/components/query-state'
import { useToast } from '@/components/toast-context'
import { Button } from '@/components/ui/button'
import { useDefinition } from '@/features/definition/api'
import {
  useRecord,
  useRecordHistory,
  useRecords,
  useRecordStatusAction,
  useRestoreRecordVersion,
  useSaveRecord,
  useTagSuggestions,
  type RecordStatusAction,
} from '@/features/records/api'
import { RecordForm } from '@/features/records/record-form'
import type { CatalogRecord, RecordStatus, RecordValues } from '@/features/records/schema'
import { localeFromPathname, localizedPath } from '@/i18n/locale'
import { ApiError } from '@/lib/api'

const statuses: (RecordStatus | 'all')[] = [
  'all',
  'draft',
  'published',
  'unpublished',
  'deleted',
]

function summary(values: RecordValues): string {
  for (const value of Object.values(values)) {
    if (typeof value === 'string' && value !== '') return value
  }
  return ''
}

const actionLabels: Record<RecordStatusAction, string> = {
  publish: 'records.publish',
  unpublish: 'records.unpublish',
  delete: 'records.delete',
  recover: 'records.recover',
}
const actionDoneLabels: Record<RecordStatusAction, string> = {
  publish: 'records.published',
  unpublish: 'records.unpublished',
  delete: 'records.deleted',
  recover: 'records.recovered',
}

function availableActions(status: RecordStatus): RecordStatusAction[] {
  switch (status) {
    case 'draft':
    case 'unpublished':
      return ['publish', 'delete']
    case 'published':
      return ['unpublish', 'delete']
    case 'deleted':
      return ['recover']
  }
}

/** Publish / unpublish / delete buttons for one record. */
function RecordStatusActions({ record }: { record: CatalogRecord }) {
  const { t } = useTranslation()
  const action = useRecordStatusAction()
  const { toast } = useToast()
  const run = async (candidate: RecordStatusAction) => {
    if (
      candidate === 'delete' &&
      !window.confirm(
        t(record.recordType === 'parent' ? 'records.deleteParentConfirm' : 'records.deleteConfirm'),
      )
    )
      return
    try {
      await action.mutateAsync({ id: record.id, action: candidate })
      toast(t(actionDoneLabels[candidate]))
    } catch {
      // Shown via the alert below.
    }
  }
  return (
    <span className="flex items-center gap-2">
      {availableActions(record.status).map((candidate) => (
        <Button
          key={candidate}
          type="button"
          variant="secondary"
          size="sm"
          disabled={action.isPending}
          onClick={() => void run(candidate)}
        >
          {t(actionLabels[candidate])}
        </Button>
      ))}
      {action.isError && (
        <span role="alert" className="text-sm text-destructive">
          {action.error instanceof ApiError && action.error.status === 400
            ? t('records.publishInvalid')
            : t('records.actionFailed')}
        </span>
      )}
    </span>
  )
}

export function RecordListPage() {
  const { t } = useTranslation()
  const location = useLocation()
  const locale = localeFromPathname(location.pathname)
  const [status, setStatus] = useState<RecordStatus | 'all'>('all')
  const [page, setPage] = useState(1)
  const records = useRecords({ ...(status === 'all' ? {} : { status }), page })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('records.title')}</h1>
        <Button asChild>
          <Link to={localizedPath('/admin/records/new', locale)}>{t('records.new')}</Link>
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="record-status-filter" className="text-sm">
          {t('records.status')}
        </label>
        <select
          id="record-status-filter"
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as RecordStatus | 'all')
            setPage(1)
          }}
        >
          {statuses.map((candidate) => (
            <option key={candidate} value={candidate}>
              {t(`records.statuses.${candidate}`)}
            </option>
          ))}
        </select>
      </div>
      <QueryState query={records} isEmpty={(data) => data.records.length === 0} emptyMessage={t('records.empty')}>
        {(data) => (
          <ul className="flex flex-col divide-y">
            {data.records.map((record) => (
              <li key={record.id} className="flex items-center gap-4 py-3">
                <Link
                  className="font-medium underline-offset-4 hover:underline"
                  to={localizedPath(`/admin/records/${record.id}`, locale)}
                >
                  {summary(record.values) || record.id}
                </Link>
                <span className="text-sm text-muted-foreground">
                  {t(`records.types.${record.recordType}`)} /{' '}
                  {t(`records.statuses.${record.status}`)}
                </span>
                <span className="ml-auto flex items-center gap-4">
                  <RecordStatusActions record={record} />
                  <span className="text-sm text-muted-foreground">
                    {new Date(record.updatedAt).toLocaleString()}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
      {records.data && records.data.total > records.data.pageSize && (
        <div className="flex items-center gap-4">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            {t('records.previousPage')}
          </Button>
          <span className="text-sm text-muted-foreground">
            {t('records.pageInfo', { page, total: records.data.total })}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={page * records.data.pageSize >= records.data.total}
            onClick={() => setPage((current) => current + 1)}
          >
            {t('records.nextPage')}
          </Button>
        </div>
      )}
    </div>
  )
}

function RecordHistorySection({ id }: { id: string }) {
  const { t } = useTranslation()
  const history = useRecordHistory(id)
  const restore = useRestoreRecordVersion()
  const { toast } = useToast()
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('records.history')}</h2>
      {restore.isError && (
        <span role="alert" className="text-sm text-destructive">
          {t('records.actionFailed')}
        </span>
      )}
      <QueryState
        query={history}
        isEmpty={(data) => data.history.length === 0}
        emptyMessage={t('records.empty')}
      >
        {(data) => (
          <ul className="flex flex-col divide-y">
            {data.history.map((entry) => (
              <li key={entry.version} className="flex items-center gap-4 py-3">
                <span className="font-medium">
                  {t('records.historyVersion', { version: entry.version })}
                </span>
                <span className="text-sm text-muted-foreground">
                  {t(`records.statuses.${entry.status}`)} / {entry.createdBy} /{' '}
                  {new Date(entry.createdAt).toLocaleString()}
                </span>
                <span className="ml-auto">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={restore.isPending}
                    onClick={() => {
                      void restore
                        .mutateAsync({ id, version: entry.version })
                        .then(() => toast(t('records.restored')))
                        .catch(() => undefined)
                    }}
                  >
                    {t('records.restoreVersion')}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </section>
  )
}

function RecordEditor({ id }: { id?: string }) {
  const { t } = useTranslation()
  const location = useLocation()
  const locale = localeFromPathname(location.pathname)
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const parentIdParam = searchParams.get('parentId')
  const definition = useDefinition()
  const record = useRecord(id ?? '')
  const children = useRecords({ parentId: id ?? '', pageSize: 100 }, id !== undefined)
  const saveRecord = useSaveRecord()
  const tagRecordType = id ? record.data?.recordType : parentIdParam ? 'child' : 'parent'
  const tagSuggestions = useTagSuggestions(tagRecordType ?? 'parent', tagRecordType !== undefined)
  const { toast } = useToast()

  const onSave = async (values: RecordValues) => {
    try {
      const saved = await saveRecord.mutateAsync({
        id,
        values,
        recordType: id ? undefined : parentIdParam ? 'child' : 'parent',
        parentId: id ? undefined : parentIdParam,
        expectedVersion: id ? record.data?.version : undefined,
      })
      toast(t('records.saved'))
      if (!id) {
        void navigate(localizedPath(`/admin/records/${saved.id}`, locale), { replace: true })
      }
    } catch {
      // Shown via the alert below.
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">
        {id ? t('records.editTitle') : t('records.newTitle')}
      </h1>
      {saveRecord.isError && (
        <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
          <span>
            {saveRecord.error instanceof ApiError && saveRecord.error.status === 400
              ? t('records.invalid')
              : t('records.saveFailed')}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              saveRecord.reset()
              void definition.refetch()
              void record.refetch()
            }}
          >
            {t('records.reload')}
          </Button>
        </div>
      )}
      <QueryState query={definition}>
        {(definitionData) =>
          id ? (
            <QueryState query={record}>
              {(recordData) => (
                <>
                  <div className="flex items-center gap-4">
                    <span className="text-sm text-muted-foreground">
                      {t('records.status')}: {t(`records.statuses.${recordData.status}`)}
                    </span>
                    <RecordStatusActions record={recordData} />
                  </div>
                  {recordData.parentId && (
                    <Link
                      className="text-sm underline-offset-4 hover:underline"
                      to={localizedPath(`/admin/records/${recordData.parentId}`, locale)}
                    >
                      {t('records.backToParent')}
                    </Link>
                  )}
                  <RecordForm
                    key={recordData.updatedAt}
                    fields={
                      (recordData.recordType === 'child'
                        ? definitionData.document.recordTypes.child
                        : definitionData.document.recordTypes.parent
                      )?.fields ?? []
                    }
                    initial={recordData.values}
                    saving={saveRecord.isPending}
                    onSave={onSave}
                    tagSuggestions={tagSuggestions.data?.tags}
                  />
                  {recordData.recordType === 'parent' &&
                    definitionData.document.recordTypes.child && (
                      <section className="flex flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <h2 className="text-lg font-semibold">
                            {definitionData.document.recordTypes.child.label}
                          </h2>
                          <Button asChild variant="secondary" size="sm">
                            <Link
                              to={localizedPath(
                                `/admin/records/new?parentId=${recordData.id}`,
                                locale,
                              )}
                            >
                              {t('records.newChild')}
                            </Link>
                          </Button>
                        </div>
                        <QueryState
                          query={children}
                          isEmpty={(data) => data.records.length === 0}
                          emptyMessage={t('records.empty')}
                        >
                          {(data) => (
                            <ul className="flex flex-col divide-y">
                              {data.records.map((child) => (
                                <li key={child.id} className="flex items-center gap-4 py-3">
                                  <Link
                                    className="font-medium underline-offset-4 hover:underline"
                                    to={localizedPath(`/admin/records/${child.id}`, locale)}
                                  >
                                    {summary(child.values) || child.id}
                                  </Link>
                                  <span className="text-sm text-muted-foreground">
                                    {t(`records.statuses.${child.status}`)}
                                  </span>
                                  <span className="ml-auto">
                                    <RecordStatusActions record={child} />
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </QueryState>
                      </section>
                    )}
                  <RecordHistorySection id={recordData.id} />
                </>
              )}
            </QueryState>
          ) : (
            <RecordForm
              fields={
                (parentIdParam
                  ? definitionData.document.recordTypes.child
                  : definitionData.document.recordTypes.parent
                )?.fields ?? []
              }
              initial={{}}
              saving={saveRecord.isPending}
              onSave={onSave}
              tagSuggestions={tagSuggestions.data?.tags}
            />
          )
        }
      </QueryState>
    </div>
  )
}

export function RecordNewPage() {
  return <RecordEditor />
}

export function RecordEditPage() {
  const { id } = useParams()
  return <RecordEditor id={id} />
}
