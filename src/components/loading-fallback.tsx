import { useTranslation } from 'react-i18next'

export function LoadingFallback() {
  const { t } = useTranslation()
  return <p role="status" className="text-muted-foreground">{t('common.loading')}</p>
}
