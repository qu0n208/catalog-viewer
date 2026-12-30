import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { BarChart } from '@/components/bar-chart'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useLocale } from '@/i18n/use-locale'
import { formatNumber } from '@/lib/format'

function HomePage() {
  const { t } = useTranslation()
  const locale = useLocale()
  const [count, setCount] = useState(0)

  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <h1 className="text-4xl font-semibold tracking-tight">{t('home.title')}</h1>
        <p className="text-muted-foreground">
          <Trans
            i18nKey="home.editHint"
            components={{
              file: <code className="font-mono text-sm" />,
              hmr: <code className="font-mono text-sm" />,
            }}
          />
        </p>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('home.designTitle')}</CardTitle>
          <CardDescription>{t('home.designDescription')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Label htmlFor="name">{t('home.name')}</Label>
          <Input id="name" placeholder={t('home.namePlaceholder')} />
        </CardContent>
        <CardFooter>
          <Button
            type="button"
            onClick={() => setCount((current) => current + 1)}
          >
            {t('home.count', { count })}
          </Button>
        </CardFooter>
      </Card>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('home.chartTitle')}</CardTitle>
          <CardDescription>{t('home.chartDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <BarChart title={t('home.chartItemsByCategory')} data={[
            { label: t('home.categoryA'), value: 12 },
            { label: t('home.categoryB'), value: 7 },
            { label: t('home.categoryC'), value: 4 },
          ]} />
        </CardContent>
      </Card>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t('home.tableTitle')}</CardTitle>
          <CardDescription>{t('home.tableDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader><TableRow><TableHead>{t('home.tableCategory')}</TableHead><TableHead>{t('home.tableItems')}</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell>{t('home.categoryA')}</TableCell><TableCell>{formatNumber(1200, locale)}</TableCell></TableRow>
              <TableRow><TableCell>{t('home.categoryB')}</TableCell><TableCell>{formatNumber(700, locale)}</TableCell></TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}

export default HomePage
