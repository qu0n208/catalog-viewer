import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ItemForm } from '@/features/items/item-form'
import { localizedPath } from '@/i18n/locale'
import { useLocale } from '@/i18n/use-locale'

function ItemNewPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const navigate = useNavigate()
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">{t('items.newTitle')}</h1>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('items.createTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <ItemForm onCreated={() => void navigate(localizedPath('/items', locale))} />
        </CardContent>
      </Card>
    </div>
  )
}

export default ItemNewPage
