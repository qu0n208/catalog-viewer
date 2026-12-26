import { useTranslation } from 'react-i18next'

import { QueryState } from '@/components/query-state'
import { useToast } from '@/components/toast-context'
import { Button } from '@/components/ui/button'
import { useDefinition, useSaveDefinition } from '@/features/definition/api'
import { DefinitionForm } from '@/features/definition/definition-form'
import { ApiError } from '@/lib/api'

function DefinitionPage() {
  const { t } = useTranslation()
  const definition = useDefinition()
  const saveDefinition = useSaveDefinition()
  const { toast } = useToast()

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">{t('definition.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('definition.description')}</p>
        {definition.data && (
          <p className="text-sm text-muted-foreground">
            {t('definition.currentVersion', { version: definition.data.version })}
          </p>
        )}
      </div>
      <QueryState query={definition}>
        {(data) => (
          <>
            {saveDefinition.isError && (
              <div role="alert" className="flex items-center gap-3 text-sm text-destructive">
                <span>
                  {saveDefinition.error instanceof ApiError &&
                  saveDefinition.error.status === 409
                    ? t('definition.conflict')
                    : t('definition.saveFailed')}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    saveDefinition.reset()
                    void definition.refetch()
                  }}
                >
                  {t('definition.reload')}
                </Button>
              </div>
            )}
            <DefinitionForm
              key={data.version}
              initial={data.document}
              saving={saveDefinition.isPending}
              onSave={async (document) => {
                try {
                  await saveDefinition.mutateAsync({
                    expectedVersion: data.version,
                    document,
                  })
                  toast(t('definition.saved'))
                } catch {
                  // Shown via the alert above.
                }
              }}
            />
          </>
        )}
      </QueryState>
    </div>
  )
}

export default DefinitionPage
