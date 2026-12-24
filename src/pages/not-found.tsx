import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { localizedPath } from '@/i18n/locale'
import { useLocale } from '@/i18n/use-locale'

function NotFoundPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  return (
    <div className="flex flex-col items-center gap-4 py-16 text-center">
      <p className="text-sm font-medium text-muted-foreground">404</p>
      <h1 className="text-3xl font-semibold tracking-tight">{t('notFound.title')}</h1>
      <p className="text-muted-foreground">{t('notFound.description')}</p>
      <Button asChild>
        <Link to={localizedPath('/', locale)}>{t('notFound.backHome')}</Link>
      </Button>
    </div>
  )
}

export default NotFoundPage
