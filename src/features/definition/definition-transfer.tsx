import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useToast } from '@/components/toast-context'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'

import {
  useDefinitionHistory,
  useExportDefinition,
  useImportDefinition,
  useRestoreDefinition,
} from './api'
import { definitionDocumentSchema, definitionResponseSchema } from './schema'

/** Export / import and history restore for the metadata definition
 * (FR-DEF-05, FR-DEF-06, FR-DEF-08). Administrator-only API. */
export function DefinitionTransfer({ currentVersion }: { currentVersion: number }) {
  const { t } = useTranslation()
  const { toast } = useToast()
  const exportDefinition = useExportDefinition()
  const importDefinition = useImportDefinition()
  const history = useDefinitionHistory()
  const restoreDefinition = useRestoreDefinition()
  const fileInput = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)

  const warnAndRetry = async (
    error: unknown,
    retry: () => Promise<unknown>,
    doneMessage: string,
  ) => {
    const body = error instanceof ApiError ? error.body : undefined
    const warnings =
      body && typeof body === 'object' && 'warnings' in body
        ? (body as { warnings?: unknown[] }).warnings
        : undefined
    const prohibitions =
      body && typeof body === 'object' && 'prohibitions' in body
        ? (body as { prohibitions?: unknown[] }).prohibitions
        : undefined
    if (
      warnings &&
      warnings.length > 0 &&
      (!prohibitions || prohibitions.length === 0) &&
      window.confirm(t('definition.changeWarning'))
    ) {
      await retry()
      toast(doneMessage)
      return
    }
    setError(
      error instanceof ApiError && error.status === 409
        ? t('definition.conflict')
        : error instanceof ApiError && error.status === 400
          ? t('definition.changeProhibited')
          : t('definition.saveFailed'),
    )
  }

  const onExport = async () => {
    setError(null)
    try {
      const payload = await exportDefinition.mutateAsync()
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `definition-v${payload.version}.json`
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setError(t('definition.saveFailed'))
    }
  }

  const onImportFile = async (file: File) => {
    setError(null)
    let document
    try {
      const parsed: unknown = JSON.parse(await file.text())
      // Accept the exported { version, document } payload or a bare document.
      const wrapped = definitionResponseSchema.safeParse(parsed)
      document = wrapped.success
        ? wrapped.data.document
        : definitionDocumentSchema.parse(parsed)
    } catch {
      setError(t('definition.importInvalid'))
      return
    }
    if (!window.confirm(t('definition.importConfirm'))) return
    try {
      await importDefinition.mutateAsync({ expectedVersion: currentVersion, document })
      toast(t('definition.imported'))
    } catch (error) {
      await warnAndRetry(
        error,
        () =>
          importDefinition.mutateAsync({
            expectedVersion: currentVersion,
            document,
            confirmWarnings: true,
          }),
        t('definition.imported'),
      )
    }
  }

  const onRestore = async (version: number) => {
    setError(null)
    if (!window.confirm(t('definition.restoreConfirm', { version }))) return
    try {
      await restoreDefinition.mutateAsync({ version, expectedVersion: currentVersion })
      toast(t('definition.restored'))
    } catch (error) {
      await warnAndRetry(
        error,
        () =>
          restoreDefinition.mutateAsync({
            version,
            expectedVersion: currentVersion,
            confirmWarnings: true,
          }),
        t('definition.restored'),
      )
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{t('definition.exportImport')}</h2>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="button" variant="secondary" onClick={() => void onExport()}>
          {t('definition.export')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => fileInput.current?.click()}
        >
          {t('definition.import')}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          aria-label={t('definition.import')}
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void onImportFile(file)
          }}
        />
      </div>
      <h2 className="text-lg font-semibold">{t('definition.history')}</h2>
      {history.data && history.data.versions.length === 0 && (
        <p className="text-sm text-muted-foreground">{t('definition.historyEmpty')}</p>
      )}
      <ul className="flex flex-col gap-2">
        {history.data?.versions.map((entry) => (
          <li key={entry.version} className="flex items-center gap-3 text-sm">
            <span>
              {t('definition.historyVersion', {
                version: entry.version,
                createdBy: entry.createdBy,
                createdAt: entry.createdAt,
              })}
            </span>
            {entry.version !== currentVersion && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void onRestore(entry.version)}
              >
                {t('definition.restore')}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
