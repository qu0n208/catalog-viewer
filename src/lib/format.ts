import { DEFAULT_LOCALE, type Locale } from '@/i18n/locale'

/**
 * Shared date/number formatting. Keep locale decisions in one place:
 * callers pass the active UI locale (default ja) and Intl formatters
 * are cached per locale instead of being rebuilt on every call.
 */
const INTL_LOCALES: Record<Locale, string> = {
  ja: 'ja-JP',
  en: 'en-US',
}

const DEFAULT_CURRENCIES: Record<Locale, string> = {
  ja: 'JPY',
  en: 'USD',
}

const dateFormatters = new Map<Locale, Intl.DateTimeFormat>()
const dateTimeFormatters = new Map<Locale, Intl.DateTimeFormat>()
const numberFormatters = new Map<Locale, Intl.NumberFormat>()
const currencyFormatters = new Map<string, Intl.NumberFormat>()
const relativeTimeFormatters = new Map<Locale, Intl.RelativeTimeFormat>()

function cached<K, V>(cache: Map<K, V>, key: K, create: () => V): V {
  let formatter = cache.get(key)
  if (!formatter) {
    formatter = create()
    cache.set(key, formatter)
  }
  return formatter
}

export function formatDate(value: string | Date, locale: Locale = DEFAULT_LOCALE): string {
  return cached(
    dateFormatters,
    locale,
    () => new Intl.DateTimeFormat(INTL_LOCALES[locale], { dateStyle: 'medium' }),
  ).format(new Date(value))
}

export function formatDateTime(value: string | Date, locale: Locale = DEFAULT_LOCALE): string {
  return cached(
    dateTimeFormatters,
    locale,
    () =>
      new Intl.DateTimeFormat(INTL_LOCALES[locale], {
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
  ).format(new Date(value))
}

export function formatNumber(value: number, locale: Locale = DEFAULT_LOCALE): string {
  return cached(numberFormatters, locale, () => new Intl.NumberFormat(INTL_LOCALES[locale])).format(
    value,
  )
}

export function formatCurrency(
  value: number,
  locale: Locale = DEFAULT_LOCALE,
  currency: string = DEFAULT_CURRENCIES[locale],
): string {
  return cached(
    currencyFormatters,
    `${locale}:${currency}`,
    () => new Intl.NumberFormat(INTL_LOCALES[locale], { style: 'currency', currency }),
  ).format(value)
}

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
  ['second', 1],
]

export function formatRelativeTime(
  value: string | Date,
  locale: Locale = DEFAULT_LOCALE,
  now: Date = new Date(),
): string {
  const diffSeconds = Math.round((new Date(value).getTime() - now.getTime()) / 1000)
  const [unit, seconds] =
    RELATIVE_UNITS.find(([, unitSeconds]) => Math.abs(diffSeconds) >= unitSeconds) ??
    RELATIVE_UNITS[RELATIVE_UNITS.length - 1]!
  return cached(
    relativeTimeFormatters,
    locale,
    () => new Intl.RelativeTimeFormat(INTL_LOCALES[locale], { numeric: 'auto' }),
  ).format(Math.round(diffSeconds / seconds), unit)
}
