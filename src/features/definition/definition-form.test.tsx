import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { DefinitionForm } from './definition-form'
import type { DefinitionDocument } from './schema'

function initialDocument(): DefinitionDocument {
  return {
    schemaVersion: 1,
    site: { name: '', description: '', searchInflow: true },
    operations: { backupFrequency: 'weekly' },
    permissions: { editorScope: 'all' },
    recordTypes: { parent: { label: '店舗', fields: [] } },
    display: {
      list: { format: 'card', fields: [] },
      detail: { fields: [], graph: 'bar' },
      searchFields: [],
      filterFields: [],
      sortFields: [],
    },
  }
}

describe('DefinitionForm', () => {
  it('does not save when the parent type label is empty', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async () => {})
    render(<DefinitionForm initial={initialDocument()} onSave={onSave} />)

    await user.clear(screen.getByLabelText('タイプ名'))
    await user.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('親タイプ名は必須です。')).toBeInTheDocument()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('saves an added field with its generated immutable id', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn(async (_document: DefinitionDocument) => {})
    render(<DefinitionForm initial={initialDocument()} onSave={onSave} />)

    await user.click(screen.getByRole('button', { name: '項目を追加' }))
    await user.type(screen.getByLabelText('項目名'), '店名')
    await user.click(screen.getByRole('button', { name: '保存' }))

    await vi.waitFor(() => expect(onSave).toHaveBeenCalledOnce())
    const saved = onSave.mock.calls[0]![0]
    expect(saved.recordTypes.parent.label).toBe('店舗')
    expect(saved.recordTypes.parent.fields).toHaveLength(1)
    expect(saved.recordTypes.parent.fields[0]?.label).toBe('店名')
    expect(saved.recordTypes.parent.fields[0]?.id).toMatch(/^field-/)
  })
})
