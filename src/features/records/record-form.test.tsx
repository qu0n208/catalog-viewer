import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { FieldDefinition } from '@/features/definition/schema'

import { RecordForm } from './record-form'
import type { RecordValues } from './schema'

const fields: FieldDefinition[] = [
  {
    id: 'name',
    label: '店名',
    type: 'string',
    required: true,
    visibleToViewer: true,
    order: 0,
    maxLength: 100,
  },
  {
    id: 'score',
    label: '評価',
    type: 'number',
    required: false,
    visibleToViewer: true,
    order: 1,
    min: 0,
    max: 5,
    decimalPlaces: 1,
  },
  {
    id: 'tags',
    label: 'タグ',
    type: 'tags',
    required: false,
    visibleToViewer: true,
    order: 2,
  },
]

describe('RecordForm', () => {
  it('renders inputs from the definition and saves typed values', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (_values: RecordValues) => {})
    render(<RecordForm fields={fields} initial={{}} saving={false} onSave={onSave} />)

    await user.type(screen.getByLabelText(/店名/), '店A')
    await user.type(screen.getByLabelText(/評価/), '4.5')
    await user.type(screen.getByLabelText(/タグ/), '辛い, 駅近')
    await user.click(screen.getByRole('button', { name: '下書き保存' }))

    expect(onSave).toHaveBeenCalledWith({
      name: '店A',
      score: 4.5,
      tags: ['辛い', '駅近'],
    })
  })

  it('saves a draft with required fields left empty', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (_values: RecordValues) => {})
    render(<RecordForm fields={fields} initial={{}} saving={false} onSave={onSave} />)

    await user.click(screen.getByRole('button', { name: '下書き保存' }))

    expect(onSave).toHaveBeenCalledWith({ name: null, score: null, tags: null })
  })
  it('selects existing tags and dedupes exact duplicates with free input', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (_values: RecordValues) => {})
    render(
      <RecordForm
        fields={fields}
        initial={{}}
        saving={false}
        onSave={onSave}
        tagSuggestions={{ tags: [{ value: '辛い', count: 2 }, { value: '駅近', count: 1 }] }}
      />,
    )
    await user.click(screen.getByRole('button', { name: '辛い (2)' }))
    await user.type(screen.getByLabelText(/タグ/), ', 辛い, 新規')
    await user.click(screen.getByRole('button', { name: '下書き保存' }))
    expect(onSave).toHaveBeenCalledWith({ name: null, score: null, tags: ['辛い', '新規'] })
  })

  it('renders slider and step selection from the definition and saves values', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (_values: RecordValues) => {})
    const numericFields: FieldDefinition[] = [
      { id: 'heat', label: '辛さ', type: 'number', required: false, visibleToViewer: true, order: 0, min: 0, max: 5, inputMethod: 'slider', step: 1 },
      { id: 'rating', label: '段階', type: 'number', required: false, visibleToViewer: true, order: 1, min: 1, max: 5, inputMethod: 'stepSelect', step: 1 },
    ]
    render(<RecordForm fields={numericFields} initial={{ heat: 2 }} saving={false} onSave={onSave} />)
    expect(screen.getByLabelText(/辛さ/)).toHaveAttribute('type', 'range')
    await user.selectOptions(screen.getByLabelText(/段階/), '4')
    await user.click(screen.getByRole('button', { name: '下書き保存' }))
    expect(onSave).toHaveBeenCalledWith({ heat: 2, rating: 4 })
  })

  it('renders ordinary numeric input when inputMethod is unset', () => {
    render(<RecordForm fields={fields} initial={{}} saving={false} onSave={vi.fn(async () => {})} />)
    expect(screen.getByLabelText(/評価/)).toHaveAttribute('type', 'number')
  })
})
