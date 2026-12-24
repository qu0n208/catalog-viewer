import { useTranslation } from 'react-i18next'

export type BarChartDatum = { label: string; value: number }

/**
 * Dependency-free SVG bar chart.
 * Chosen over a chart library for the template: no bundle/maintenance cost,
 * full control of accessibility. The same data is also rendered as a table
 * (visually hidden) so screen readers get exact values. Revisit a library
 * (e.g. Recharts) when interactive or multi-series charts are needed.
 */
export function BarChart({ title, data, unit = '' }: { title: string; data: BarChartDatum[]; unit?: string }) {
  const { t } = useTranslation()
  const max = Math.max(1, ...data.map((d) => Math.max(0, d.value)))
  const width = 560
  const rowHeight = 36
  const labelWidth = 120
  const height = data.length * rowHeight
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="font-medium">{title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="w-full max-w-xl">
        {data.map((d, i) => {
          const y = i * rowHeight
          const barWidth = ((width - labelWidth - 60) * Math.max(0, d.value)) / max
          return (
            <g key={`${d.label}-${i}`}>
              <text x={0} y={y + 20} className="fill-current text-sm"><title>{d.label}</title>{d.label.length > 14 ? `${d.label.slice(0, 13)}…` : d.label}</text>
              <rect x={labelWidth} y={y + 6} width={barWidth} height={20} rx={4} className="fill-primary" />
              <text x={labelWidth + barWidth + 8} y={y + 20} className="fill-current text-sm">
                {d.value}{unit}
              </text>
            </g>
          )
        })}
      </svg>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th scope="col">{t('chart.label')}</th><th scope="col">{t('chart.value')}</th></tr></thead>
        <tbody>
          {data.map((d, i) => (
            <tr key={`${d.label}-${i}`}><th scope="row">{d.label}</th><td>{d.value}{unit}</td></tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
