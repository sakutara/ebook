/** ISO 639-1 source language code → country / origin display label. */
const SOURCE_LANG_LABELS: Record<string, string> = {
  zh: 'Trung Quốc',
  en: 'Anh',
  ja: 'Nhật Bản',
  ko: 'Hàn Quốc',
  fr: 'Pháp',
  es: 'Tây Ban Nha',
  sv: 'Thụy Điển',
  de: 'Đức',
  ru: 'Nga',
  it: 'Ý',
  pt: 'Bồ Đào Nha',
  th: 'Thái Lan',
  he: 'Israel',
  cy: 'Wales',
  vi: 'Việt Nam',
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
