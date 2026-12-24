import { Trans, useTranslation } from 'react-i18next'

function AboutPage() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">{t('about.title')}</h1>
      <p className="max-w-prose text-muted-foreground">
        <Trans
          i18nKey="about.body"
          components={{
            pages: <code className="font-mono text-sm" />,
            router: <code className="font-mono text-sm" />,
          }}
        />
      </p>
    </div>
  )
}

export default AboutPage
