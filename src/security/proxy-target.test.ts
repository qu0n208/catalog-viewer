import { describe, expect, it } from 'vitest'
import { resolveProxyTarget } from '../../scripts/proxy-target.mjs'

const upstream = 'http://api:3000'

describe('resolveProxyTarget', () => {
  it('maps /api paths onto the fixed upstream origin', () => {
    expect(resolveProxyTarget('/api/definition', '?a=1', upstream)?.href).toBe(
      'http://api:3000/definition?a=1',
    )
    expect(resolveProxyTarget('/api', '', upstream)?.href).toBe('http://api:3000/')
  })

  it('does not let //host paths escape to another origin', () => {
    const target = resolveProxyTarget('/api//evil.example/x', '', upstream)
    expect(target?.origin).toBe('http://api:3000')
    expect(target?.href).toBe('http://api:3000/evil.example/x')
  })

  it('does not let backslash host paths escape to another origin', () => {
    const target = resolveProxyTarget('/api/\\evil.example/x', '', upstream)
    expect(target?.origin).toBe('http://api:3000')
    expect(target?.href).toBe('http://api:3000/evil.example/x')
  })
})
