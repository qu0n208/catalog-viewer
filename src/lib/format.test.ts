import { describe, expect, it } from 'vitest'

import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatRelativeTime,
} from './format'

describe('format helpers', () => {
  it('formats numbers with grouping (ja default)', () => {
    expect(formatNumber(1234567)).toBe('1,234,567')
    expect(formatNumber(1234567, 'en')).toBe('1,234,567')
  })

  it('formats dates per locale', () => {
    expect(formatDate('2026-12-20T12:00:00.000Z')).toContain('2026')
    expect(formatDate('2026-12-20T12:00:00.000Z', 'en')).toContain('2026')
    expect(formatDate('2026-12-20T12:00:00.000Z', 'en')).toContain('Dec')
  })

  it('formats currency with the locale default currency', () => {
    expect(formatCurrency(1200)).toContain('1,200')
    expect(formatCurrency(1200, 'en')).toBe('$1,200.00')
    expect(formatCurrency(1200, 'en', 'JPY')).toContain('1,200')
  })

  it('formats relative time per locale', () => {
    const now = new Date('2026-12-20T12:00:00.000Z')
    const yesterday = new Date('2026-12-19T12:00:00.000Z')
    expect(formatRelativeTime(yesterday, 'ja', now)).toBe('昨日')
    expect(formatRelativeTime(yesterday, 'en', now)).toBe('yesterday')
    expect(formatRelativeTime(now, 'en', now)).toContain('now')
  })
})
