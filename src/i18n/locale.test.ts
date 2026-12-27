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
    expect(localeFromPathname('/about')).toBe('ja')
    expect(localeFromPathname('/en')).toBe('en')
    expect(localeFromPathname('/en/about')).toBe('en')
    expect(localeFromPathname('/english')).toBe('ja')
  })

  it('strips and adds locale prefixes', () => {
    expect(stripLocalePrefix('/en')).toBe('/')
    expect(stripLocalePrefix('/en/about')).toBe('/about')
    expect(stripLocalePrefix('/about')).toBe('/about')
    expect(localizedPath('/about', 'ja')).toBe('/about')
    expect(localizedPath('/about', 'en')).toBe('/en/about')
    expect(localizedPath('/', 'en')).toBe('/en')
    expect(localizedPath('/en/about', 'ja')).toBe('/about')
  })

  it('switches the same page between locales', () => {
    expect(switchLocalePath('/records/1', 'en')).toBe('/en/records/1')
    expect(switchLocalePath('/en/records/1', 'ja')).toBe('/records/1')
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
