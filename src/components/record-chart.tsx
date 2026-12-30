import { useTranslation } from 'react-i18next'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export type RecordChartKind = 'radar' | 'bar' | 'pie'
export type RecordChartDatum = {
  label: string
  value: number
  /** Axis scale from the field definition (max), when set. */
  max?: number
  unit?: string
}

const pieColors = [
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#d97706',
  '#7c3aed',
  '#0891b2',
  '#db2777',
  '#65a30d',
]

function scaleOf(data: RecordChartDatum[]): number {
  return Math.max(1, ...data.map((d) => Math.max(0, d.max ?? d.value)))
}

function BarSvg({ title, data }: { title: string; data: RecordChartDatum[] }) {
  const scale = scaleOf(data)
  const width = 560
  const rowHeight = 36
  const labelWidth = 120
  const height = data.length * rowHeight
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} className="w-full max-w-xl">
      {data.map((d, i) => {
        const y = i * rowHeight
        const barWidth = ((width - labelWidth - 80) * Math.max(0, d.value)) / scale
        return (
          <g key={`${d.label}-${i}`}>
            <text x={0} y={y + 20} className="fill-current text-sm">
              <title>{d.label}</title>
              {d.label.length > 14 ? `${d.label.slice(0, 13)}…` : d.label}
            </text>
            <rect x={labelWidth} y={y + 6} width={barWidth} height={20} rx={4} className="fill-primary" />
            <text x={labelWidth + barWidth + 8} y={y + 20} className="fill-current text-sm">
              {d.value}
              {d.unit ?? ''}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function RadarSvg({ title, data }: { title: string; data: RecordChartDatum[] }) {
  const scale = scaleOf(data)
  const size = 320
  const center = size / 2
  const radius = 110
  const point = (i: number, ratio: number) => {
    const angle = (Math.PI * 2 * i) / data.length - Math.PI / 2
    return {
      x: center + radius * ratio * Math.cos(angle),
      y: center + radius * ratio * Math.sin(angle),
    }
  }
  const polygon = (ratioOf: (d: RecordChartDatum) => number) =>
    data.map((d, i) => {
      const { x, y } = point(i, ratioOf(d))
      return `${x.toFixed(1)},${y.toFixed(1)}`
    }).join(' ')
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={title} className="w-full max-w-sm">
      {[0.25, 0.5, 0.75, 1].map((ratio) => (
        <polygon
          key={ratio}
          points={polygon(() => ratio)}
          className="fill-none stroke-muted-foreground/40"
        />
      ))}
      {data.map((d, i) => {
        const outer = point(i, 1)
        const label = point(i, 1.18)
        return (
          <g key={`${d.label}-${i}`}>
            <line x1={center} y1={center} x2={outer.x} y2={outer.y} className="stroke-muted-foreground/40" />
            <text x={label.x} y={label.y} textAnchor="middle" className="fill-current text-sm">
              {d.label}
            </text>
          </g>
        )
      })}
      <polygon
        points={polygon((d) => Math.min(1, Math.max(0, d.value) / (d.max ?? scale)))}
        className="fill-primary/30 stroke-primary"
      />
    </svg>
  )
}

function PieSvg({ title, data }: { title: string; data: RecordChartDatum[] }) {
  const slices = data.filter((d) => d.value > 0)
  const total = slices.reduce((sum, d) => sum + d.value, 0)
  const size = 320
  const center = size / 2
  const radius = 120
  if (total <= 0) return null
  const starts = slices.map(
    (_, i) =>
      -Math.PI / 2 +
      (slices.slice(0, i).reduce((sum, d) => sum + d.value, 0) / total) * Math.PI * 2,
  )
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={title} className="w-full max-w-sm">
      {slices.map((d, i) => {
        const sweep = (d.value / total) * Math.PI * 2
        const start = starts[i] ?? -Math.PI / 2
        const angle = start + sweep
        const x1 = center + radius * Math.cos(start)
        const y1 = center + radius * Math.sin(start)
        const x2 = center + radius * Math.cos(angle)
        const y2 = center + radius * Math.sin(angle)
        const largeArc = sweep > Math.PI ? 1 : 0
        const path =
          slices.length === 1
            ? undefined
            : `M ${center} ${center} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`
        return path ? (
          <path key={`${d.label}-${i}`} d={path} fill={pieColors[i % pieColors.length]}>
            <title>{`${d.label}: ${d.value}${d.unit ?? ''}`}</title>
          </path>
        ) : (
          <circle key={`${d.label}-${i}`} cx={center} cy={center} r={radius} fill={pieColors[0]}>
            <title>{`${d.label}: ${d.value}${d.unit ?? ''}`}</title>
          </circle>
        )
      })}
    </svg>
  )
}

/**
 * Dependency-free chart for one record's numeric fields (radar / bar /
 * pie), selected in the display definition. The same values are always
 * rendered as a visible table, so the chart is never the only way to
 * read them. Negative values appear in the table; chart geometry
 * clamps them to zero (pie shows positive shares only). A radar needs
 * at least three axes and falls back to bars below that.
 */
export function RecordChart({
  title,
  kind,
  data,
}: {
  title: string
  kind: RecordChartKind
  data: RecordChartDatum[]
}) {
  const { t } = useTranslation()
  if (data.length === 0) return null
  const effective = kind === 'radar' && data.length < 3 ? 'bar' : kind
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="font-medium">{title}</figcaption>
      {effective === 'radar' ? (
        <RadarSvg title={title} data={data} />
      ) : effective === 'pie' ? (
        <PieSvg title={title} data={data} />
      ) : (
        <BarSvg title={title} data={data} />
      )}
      <Table className="max-w-xl">
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{t('chart.label')}</TableHead>
            <TableHead scope="col">{t('chart.value')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((d, i) => (
            <TableRow key={`${d.label}-${i}`}>
              <TableHead scope="row">{d.label}</TableHead>
              <TableCell>
                {d.value}
                {d.unit ?? ''}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </figure>
  )
}
