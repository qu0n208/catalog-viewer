import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/features/auth/auth-context'
import { localizedPath } from '@/i18n/locale'
import { useLocale } from '@/i18n/use-locale'

function LoginPage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [name, setName] = useState('')
  const from = (location.state as { from?: string } | null)?.from ?? localizedPath('/', locale)
  return (
    <div className="flex justify-center">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('login.title')}</CardTitle>
          <CardDescription>{t('login.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); signIn(name || t('login.demoUser')); void navigate(from, { replace: true }) }}>
            <div className="flex flex-col gap-2">
              <Label htmlFor="name">{t('login.name')}</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('login.namePlaceholder')} />
            </div>
            <Button type="submit">{t('login.submit')}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
export default LoginPage
