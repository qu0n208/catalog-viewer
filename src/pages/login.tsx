import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/features/auth/auth-context'
import { localizedPath } from '@/i18n/locale'
import { useLocale } from '@/i18n/use-locale'

function LoginPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { signIn } = useAuth()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? localizedPath('/admin/records', locale)
  return (
    <div className="flex justify-center">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('login.title')}</CardTitle>
          <CardDescription>{t('login.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button type="button" onClick={() => signIn(from)}>{t('login.submit')}</Button>
        </CardContent>
      </Card>
    </div>
  )
}
export default LoginPage
