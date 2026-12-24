import { Component, type ErrorInfo, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { i18next } from '@/i18n/i18n'

/** Fallback UI for render-time errors. Report to an error tracker in
 * componentDidCatch when the application adopts one. Pass `resetKey`
 * (e.g. the current pathname) to recover automatically on navigation. */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string },
  { hasError: boolean; resetKey?: string }
> {
  state = { hasError: false, resetKey: this.props.resetKey }
  static getDerivedStateFromError() { return { hasError: true } }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error:', error, info.componentStack)
  }
  static getDerivedStateFromProps(
    props: { resetKey?: string },
    state: { hasError: boolean; resetKey?: string },
  ) {
    if (props.resetKey !== state.resetKey) {
      return { hasError: false, resetKey: props.resetKey }
    }
    return null
  }
  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="flex flex-col items-start gap-3 p-6">
          <p className="font-medium">{i18next.t('common.somethingWentWrong')}</p>
          <Button type="button" variant="outline" onClick={() => this.setState({ hasError: false })}>{i18next.t('common.tryAgain')}</Button>
        </div>
      )
    }
    return this.props.children
  }
}
