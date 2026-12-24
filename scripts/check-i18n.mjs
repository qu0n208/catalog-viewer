#!/usr/bin/env node
/**
 * Fail when locale catalogs drift: every locale must define the same
 * keys as the default (ja) catalog. Plural suffixes (_one/_other/...)
 * are normalized because languages need different plural forms.
 * Run via `npm run check:i18n`; the same parity is asserted in
 * src/i18n/catalogs.test.ts so the existing CI test job enforces it.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const locales = ['ja', 'en']
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/

function collectKeys(value, prefix, keys) {
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object') {
      collectKeys(child, path, keys)
    } else {
      keys.add(path.replace(PLURAL_SUFFIX, ''))
    }
  }
  return keys
}

function loadKeys(locale) {
  const file = join(root, 'src/i18n/locales', locale, 'common.json')
  return collectKeys(JSON.parse(readFileSync(file, 'utf8')), '', new Set())
}

const [base, ...rest] = locales
const baseKeys = loadKeys(base)
let failed = false
for (const locale of rest) {
  const keys = loadKeys(locale)
  const missing = [...baseKeys].filter((key) => !keys.has(key))
  const extra = [...keys].filter((key) => !baseKeys.has(key))
  if (missing.length > 0) {
    failed = true
    console.error(`${locale}: missing keys present in ${base}: ${missing.join(', ')}`)
  }
  if (extra.length > 0) {
    failed = true
    console.error(`${locale}: extra keys not in ${base}: ${extra.join(', ')}`)
  }
}
if (failed) process.exit(1)
console.log(`i18n catalogs OK: ${locales.join(', ')} share ${baseKeys.size} keys`)
