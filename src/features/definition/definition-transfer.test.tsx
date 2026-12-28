import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '@/components/toast'

import { DefinitionTransfer } from './definition-transfer'

const restore = vi.fn(async () => ({}))

vi.mock('./api', () => ({
  useExportDefinition: () => ({ mutateAsync: vi.fn(async () => ({})) }),
  useImportDefinition: () => ({ mutateAsync: vi.fn(async () => ({})) }),
  useDefinitionHistory: () => ({
    data: {
      versions: [
        { version: 2, createdBy: 'admin', createdAt: '2026-01-02T00:00:00.000Z' },
        { version: 1, createdBy: 'admin', createdAt: '2026-01-01T00:00:00.000Z' },
      ],
    },
  }),
  useRestoreDefinition: () => ({ mutateAsync: restore }),
}))

describe('DefinitionTransfer', () => {
  it('lists history and restores a past version after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <DefinitionTransfer currentVersion={2} />
      </ToastProvider>,
    )

    expect(screen.getByRole('button', { name: '定義をエクスポート' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '定義をインポート' })).toBeInTheDocument()
    const restoreButtons = screen.getAllByRole('button', { name: 'この版に戻す' })
    expect(restoreButtons).toHaveLength(1)

    await user.click(restoreButtons[0]!)
    expect(restore).toHaveBeenCalledWith({ version: 1, expectedVersion: 2 })
  })
})
