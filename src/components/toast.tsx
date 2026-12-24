import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { useTranslation } from 'react-i18next'

import { ToastContext } from '@/components/toast-context'

type Toast = { id: number; message: string }
const MAX_TOASTS = 3

/** Minimal toast pattern. Replace with a library (e.g. sonner) if richer
 * behavior (actions, variants) is needed. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((t) => t.id !== id))
  }, [])
  const toast = useCallback((message: string) => {
    const id = Date.now() + Math.random()
    setToasts((current) => [...current.slice(-(MAX_TOASTS - 1)), { id, message }])
    timers.current.set(id, setTimeout(() => dismiss(id), 4000))
  }, [dismiss])
  useEffect(() => () => {
    for (const timer of timers.current.values()) clearTimeout(timer)
  }, [])
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="fixed right-4 bottom-4 flex flex-col gap-2">
        {toasts.map((toastItem) => (
          <p key={toastItem.id} role="status" className="flex items-center gap-3 rounded-md border bg-card px-4 py-2 text-sm shadow">
            {toastItem.message}
            <button type="button" aria-label={t('common.dismiss')} onClick={() => dismiss(toastItem.id)} className="text-muted-foreground hover:text-foreground">×</button>
          </p>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
