import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { RecordChart } from './record-chart'

const data = [
  { label: '味', value: 4, max: 5 },
  { label: '価格', value: 3, max: 5 },
  { label: '接客', value: 5, max: 5 },
]

describe('RecordChart', () => {
  it.each(['radar', 'bar', 'pie'] as const)(
    'renders %s with a table alternative',
    (kind) => {
      const { container } = render(<RecordChart title="数値項目" kind={kind} data={data} />)
      expect(container.querySelector('svg')).not.toBeNull()
      // The table alternative carries the exact values.
      expect(screen.getByRole('table')).toBeInTheDocument()
      expect(screen.getByRole('rowheader', { name: '味' })).toBeInTheDocument()
      expect(screen.getByRole('cell', { name: '4' })).toBeInTheDocument()
      expect(screen.getByRole('cell', { name: '5' })).toBeInTheDocument()
    },
  )

  it('falls back to bars for a radar with fewer than three axes', () => {
    const { container } = render(
      <RecordChart title="数値項目" kind="radar" data={data.slice(0, 2)} />,
    )
    expect(container.querySelectorAll('rect').length).toBe(2)
    expect(container.querySelector('polygon')).toBeNull()
  })

  it('renders nothing without data', () => {
    const { container } = render(<RecordChart title="数値項目" kind="bar" data={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
