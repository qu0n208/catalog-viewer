import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { ToastProvider } from './toast'
import { useToast } from './toast-context'

function Trigger() {
  const { toast } = useToast()
  return <button type="button" onClick={() => toast('Saved.')}>Notify</button>
}

describe('ToastProvider', () => {
  it('shows and dismisses a toast', async () => {
    const user = userEvent.setup()
    render(<ToastProvider><Trigger /></ToastProvider>)
    await user.click(screen.getByRole('button', { name: 'Notify' }))
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument()
  })
})
