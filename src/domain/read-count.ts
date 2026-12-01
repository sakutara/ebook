/** Number of books shown in the "10 truyện hot nhất" row. */
export const HOT_LIMIT = 10

/**
 * Formats a read count for display, e.g. 1234 → "1.234 lượt đọc".
 * Uses a manual dot separator (no Intl) so output is stable across devices.
 */
export function formatReads(n: number): string {
  const digits = String(Math.trunc(n))
  let grouped = ''
  for (let i = 0; i < digits.length; i++) {
    const remaining = digits.length - i
    if (i > 0 && remaining % 3 === 0) grouped += '.'
    grouped += digits[i]
  }
  return `${grouped} lượt đọc`
}
