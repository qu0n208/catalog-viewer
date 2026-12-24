import { describe, expect, it } from 'vitest'

import en from './locales/en/common.json'
import ja from './locales/ja/common.json'

// Guards against missing translations in CI: the existing
// test:coverage job fails when catalogs drift. The same check is
// available locally via `npm run check:i18n`
// (scripts/check-i18n.mjs). Plural suffixes are normalized because
// languages need different plural forms (ja: _other, en: _one/_other).
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/

function collectKeys(value: unknown, prefix: string, keys: Set<string>): Set<string> {
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object') {
      collectKeys(child, path, keys)
    } else {
      keys.add(path.replace(PLURAL_SUFFIX, ''))
    }
  }
  return keys
}

describe('i18n catalogs', () => {
  it('ja and en define the same keys', () => {
    const jaKeys = collectKeys(ja, '', new Set())
    const enKeys = collectKeys(en, '', new Set())
    expect([...jaKeys].filter((key) => !enKeys.has(key))).toEqual([])
    expect([...enKeys].filter((key) => !jaKeys.has(key))).toEqual([])
  })

  it('every catalog value is a non-empty string', () => {
    const values: unknown[] = []
    const walk = (value: unknown) => {
      for (const child of Object.values(value as Record<string, unknown>)) {
        if (child && typeof child === 'object') walk(child)
        else values.push(child)
      }
    }
    walk(ja)
    walk(en)
    expect(values.length).toBeGreaterThan(0)
    for (const value of values) {
      expect(typeof value).toBe('string')
      expect((value as string).length).toBeGreaterThan(0)
    }
  })
})
