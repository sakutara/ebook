import type { SiteSummary } from './site-summary'

/** Day table columns, in order (ui.md W6). */
export const DAY_HEADER = [
  'Ngày', 'Xem trang', 'Mở', 'Tải', 'Tải OK', 'Tải lỗi', 'Xem lỗi', 'Lỗi app',
  'DAU', 'Mới', 'Quay lại', 'Tìm kiếm', 'Không thấy', 'Yêu cầu', 'Báo lỗi',
] as const

/** Books table columns, in order (ui.md W5). */
export const BOOKS_HEADER = ['Truyện', 'Slug', 'Xem', 'Mở', 'Tải', 'Nghe', 'Lỗi'] as const

export type CsvCell = string | number

const BOM = '﻿'
const FORMULA_START = /^[=+\-@]/
const NEEDS_QUOTES = /[",\r\n]/

/** Text cells starting with = + - or @ get an apostrophe; numbers are written as-is. */
function cell(v: CsvCell): string {
  if (typeof v === 'number') return String(v)
  const s = FORMULA_START.test(v) ? `'${v}` : v
  return NEEDS_QUOTES.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** RFC 4180 text: UTF-8 BOM, CRLF after every record. */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  return BOM + rows.map((r) => r.map(cell).join(',') + '\r\n').join('')
}

/** One row per day of the range; Mới / Quay lại come from users.daily by day (0 when absent). */
export function dayCsv(s: SiteSummary): string {
  const users = new Map(s.users.daily.map((d) => [d.day, d]))
  const rows = s.series.map((r): CsvCell[] => {
    const u = users.get(r.day)
    return [
      r.day, r.pv, r.open, r.dl, r.dlOk, r.dlFail, r.openFail, r.appError,
      r.dau, u?.new ?? 0, u?.returning ?? 0, r.searches, r.zero, r.requests, r.reports,
    ]
  })
  return toCsv([DAY_HEADER, ...rows])
}

/** Title, or "khác (<slug>)" when the slug is not in the catalog (ui.md W5). */
export function booksCsv(s: SiteSummary): string {
  const rows = s.books.map((b): CsvCell[] => [
    b.title ?? `khác (${b.book})`, b.book, b.views, b.opens, b.downloads, b.listens, b.failures,
  ])
  return toCsv([BOOKS_HEADER, ...rows])
}

export function dayCsvName(from: string, to: string): string {
  return `thong-ke-ngay_${from}_${to}.csv`
}

export function booksCsvName(from: string, to: string): string {
  return `thong-ke-truyen_${from}_${to}.csv`
}

/** Client-side download: Blob + a temporary `<a download>` click. No server call. */
export function downloadCsv(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoke after the click has been handed to the browser (immediate revoke can cancel the download in Safari).
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
