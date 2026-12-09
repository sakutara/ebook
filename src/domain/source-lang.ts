/** ISO 639-1 source language code → Vietnamese display label. */
const SOURCE_LANG_LABELS: Record<string, string> = {
  zh: 'Tiếng Trung',
  en: 'Tiếng Anh',
  ja: 'Tiếng Nhật',
  ko: 'Tiếng Hàn',
  fr: 'Tiếng Pháp',
  es: 'Tiếng Tây Ban Nha',
  sv: 'Tiếng Thụy Điển',
  de: 'Tiếng Đức',
  ru: 'Tiếng Nga',
  it: 'Tiếng Ý',
  pt: 'Tiếng Bồ Đào Nha',
  th: 'Tiếng Thái',
  he: 'Tiếng Do Thái',
  cy: 'Tiếng Wales',
  vi: 'Tiếng Việt',
}

/** Normalises a source language code to lowercase ISO 639-1 (or '' if absent/invalid). */
export function sourceLangKey(raw: string | undefined): string {
  if (typeof raw !== 'string') return ''
  const code = raw.trim().toLowerCase().split(/[-_]/)[0] ?? ''
  return /^[a-z]{2,3}$/.test(code) ? code : ''
}

/** Display label for a normalised source language code. */
export function sourceLangLabel(code: string): string {
  const key = sourceLangKey(code)
  if (key === '') return ''
  return SOURCE_LANG_LABELS[key] ?? key.toUpperCase()
}
