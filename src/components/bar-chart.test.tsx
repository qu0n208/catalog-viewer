import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { BarChart } from './bar-chart'

describe('BarChart', () => {
  it('renders bars and an accessible data table', () => {
    render(<BarChart title="Sample" unit="件" data={[{ label: 'A', value: 3 }, { label: 'B', value: 5 }]} />)
    expect(screen.getByRole('img', { name: 'Sample' })).toBeInTheDocument()
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByRole('rowheader', { name: 'B' })).toBeInTheDocument()
    expect(screen.getAllByText('5件').length).toBeGreaterThan(0)
  })
})
