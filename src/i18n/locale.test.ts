import { describe, expect, it } from 'vitest'

import {
  isSupportedLocale,
  localeFromPathname,
  localizedPath,
  stripLocalePrefix,
  switchLocalePath,
} from './locale'

describe('locale routing helpers', () => {
  it('treats unprefixed paths as ja and /en paths as en', () => {
    expect(localeFromPathname('/')).toBe('ja')
    expect(localeFromPathname('/items')).toBe('ja')
    expect(localeFromPathname('/en')).toBe('en')
    expect(localeFromPathname('/en/items')).toBe('en')
    expect(localeFromPathname('/english')).toBe('ja')
  })

  it('strips and adds locale prefixes', () => {
    expect(stripLocalePrefix('/en')).toBe('/')
    expect(stripLocalePrefix('/en/items')).toBe('/items')
    expect(stripLocalePrefix('/items')).toBe('/items')
    expect(localizedPath('/items', 'ja')).toBe('/items')
    expect(localizedPath('/items', 'en')).toBe('/en/items')
    expect(localizedPath('/', 'en')).toBe('/en')
    expect(localizedPath('/en/items', 'ja')).toBe('/items')
  })

  it('switches the same page between locales', () => {
    expect(switchLocalePath('/items/1', 'en')).toBe('/en/items/1')
    expect(switchLocalePath('/en/items/1', 'ja')).toBe('/items/1')
    expect(switchLocalePath('/', 'en')).toBe('/en')
    expect(switchLocalePath('/en', 'ja')).toBe('/')
  })

  it('validates stored locale values', () => {
    expect(isSupportedLocale('ja')).toBe(true)
    expect(isSupportedLocale('en')).toBe(true)
    expect(isSupportedLocale('fr')).toBe(false)
    expect(isSupportedLocale(null)).toBe(false)
  })
})
