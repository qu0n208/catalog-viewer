import { describe, expect, it, vi } from 'vitest'

import { createLocaleSwitcher } from './i18n'
import type { Locale } from './locale'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function fakeInstance() {
  const bundles = new Set<Locale>()
  return {
    language: 'ja' as string,
    hasResourceBundle: (locale: Locale) => bundles.has(locale),
    addResourceBundle: (locale: Locale) => {
      bundles.add(locale)
      return undefined as never
    },
    changeLanguage: vi.fn(async function (this: { language: string }, locale: string) {
      this.language = locale
      return (() => '') as never
    }),
  }
}

describe('createLocaleSwitcher', () => {
  it('a slow catalog load does not overwrite a newer switch', async () => {
    const instance = fakeInstance()
    const enCatalog = deferred<{ default: Record<string, unknown> }>()
    const switcher = createLocaleSwitcher(instance, {
      ja: async () => ({ default: {} }),
      en: () => enCatalog.promise,
    })

    // Switch to en (catalog still loading), then straight back to ja.
    const toEn = switcher.setLocale('en')
    const toJa = switcher.setLocale('ja')
    enCatalog.resolve({ default: {} })
    await Promise.all([toEn, toJa])

    expect(instance.language).toBe('ja')
    expect(instance.changeLanguage).not.toHaveBeenCalledWith('en')
  })

  it('returning before a catalog load finishes does not wait for it', async () => {
    const instance = fakeInstance()
    const enCatalog = deferred<{ default: Record<string, unknown> }>()
    const switcher = createLocaleSwitcher(instance, {
      ja: async () => ({ default: {} }),
      en: () => enCatalog.promise,
    })

    // Switch to en (catalog never resolves yet), then straight back
    // to ja. Both requests settle without the en load completing.
    const toEn = switcher.setLocale('en')
    const toJa = switcher.setLocale('ja')
    await Promise.all([toEn, toJa])

    expect(instance.language).toBe('ja')
    expect(instance.changeLanguage).not.toHaveBeenCalledWith('en')

    // The late en load must not overwrite the newer switch either.
    enCatalog.resolve({ default: {} })
    await Promise.resolve()
    expect(instance.language).toBe('ja')
  })

  it('the latest switch wins when loads finish out of order', async () => {
    const instance = fakeInstance()
    const jaCatalog = deferred<{ default: Record<string, unknown> }>()
    const switcher = createLocaleSwitcher(instance, {
      ja: () => jaCatalog.promise,
      en: async () => ({ default: {} }),
    })

    const toJa = switcher.setLocale('ja')
    const toEn = switcher.setLocale('en')
    jaCatalog.resolve({ default: {} })
    await Promise.all([toJa, toEn])

    expect(instance.language).toBe('en')
  })

  it('a failed catalog load can be retried', async () => {
    const instance = fakeInstance()
    let attempts = 0
    const switcher = createLocaleSwitcher(instance, {
      ja: async () => ({ default: {} }),
      en: async () => {
        attempts += 1
        if (attempts === 1) throw new Error('chunk load failed')
        return { default: {} }
      },
    })

    await expect(switcher.setLocale('en')).rejects.toThrow('chunk load failed')
    expect(instance.language).toBe('ja')

    await switcher.setLocale('en')
    expect(attempts).toBe(2)
    expect(instance.language).toBe('en')
  })
})
