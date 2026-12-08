import type { SiteStatsBody } from './types'

/** A top-books row: `n` is the event count for that book over the range. */
export interface TopRow {
  book: string
  /** null when the slug is not in the deployer catalog (UI shows "khác (<slug>)"). */
  title: string | null
  n: number
}

export interface SiteTotals {
  pv: number
  open: number
  dlStart: number
  dlOk: number
  dlFail: number
  openFail: number
  appError: number
  /** dlOk / dlStart; null when there are no download starts. */
  dlRate: number | null
}

export type FailGroup = 'Mất mạng' | 'Máy chủ' | 'Huỷ' | 'Hết bộ nhớ' | 'Khác'

/**
 * Pure summary of `GET /admin/site-stats` (design contract G). `users` and `cohorts` are
 * added by task 6.3 in this same file.
 */
export interface SiteSummary {
  totals: SiteTotals
  /** null when the body has no previous period (compare line hidden). */
  prevTotals: SiteTotals | null
  /** Every day from..to inclusive, zero-filled. `dl` = download starts; `fail` = dl.fail + open.fail. */
  series: { day: string; pv: number; open: number; dl: number; fail: number }[]
  /** pv, open, dlStart, dlOk. */
  funnel: [number, number, number, number]
  failReasons: { group: FailGroup; dl: number; open: number }[]
  /** Top 10 books by dlFail + openFail desc, ties by slug asc. */
  topFailing: { book: string; title: string | null; dlFail: number; openFail: number }[]
  /** Top 10 by open count desc, ties by slug asc. */
  topOpen: TopRow[]
  /** Top 10 by download-start count desc, ties by slug asc. */
  topDownload: TopRow[]
}

const TOP_N = 10

const DL_GROUP: Record<string, FailGroup> = {
  offline: 'Mất mạng',
  network: 'Mất mạng',
  server: 'Máy chủ',
  http: 'Máy chủ',
  'not-found': 'Máy chủ',
  invalid: 'Máy chủ',
  cancelled: 'Huỷ',
  quota: 'Hết bộ nhớ',
  other: 'Khác',
}

const OPEN_GROUP: Record<string, FailGroup> = {
  offline: 'Mất mạng',
  'not-found': 'Máy chủ',
  other: 'Khác',
  download: 'Khác',
  corrupt: 'Khác',
}

const GROUPS: FailGroup[] = ['Mất mạng', 'Máy chủ', 'Huỷ', 'Hết bộ nhớ', 'Khác']

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

function totalsFor(rows: SiteStatsBody['days'], from: string, to: string): SiteTotals {
  const t = { pv: 0, open: 0, dlStart: 0, dlOk: 0, dlFail: 0, openFail: 0, appError: 0 }
  for (const r of rows) {
    if (r.day < from || r.day > to) continue
    switch (r.event) {
      case 'pv': t.pv += r.n; break
      case 'open': t.open += r.n; break
      case 'dl.start': t.dlStart += r.n; break
      case 'dl.ok': t.dlOk += r.n; break
      case 'dl.fail': t.dlFail += r.n; break
      case 'open.fail': t.openFail += r.n; break
      case 'app.error': t.appError += r.n; break
    }
  }
  return { ...t, dlRate: t.dlStart === 0 ? null : t.dlOk / t.dlStart }
}

function topN(entries: Map<string, number>, titles: Map<string, string>): TopRow[] {
  return [...entries.entries()]
    .filter(([, n]) => n > 0)
    .sort(([a, na], [b, nb]) => nb - na || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, TOP_N)
    .map(([book, n]) => ({ book, title: titles.get(book) ?? null, n }))
}

export function summarizeSite(body: SiteStatsBody, titles: Map<string, string>, _today: string): SiteSummary {
  const { from, to } = body
  const totals = totalsFor(body.days, from, to)
  const prevTotals = body.prev === null ? null : totalsFor(body.days, body.prev.from, body.prev.to)

  const byDay = new Map<string, { pv: number; open: number; dl: number; fail: number }>()
  for (let d = from; d <= to; d = nextDay(d)) byDay.set(d, { pv: 0, open: 0, dl: 0, fail: 0 })
  const groups = new Map<FailGroup, { dl: number; open: number }>(GROUPS.map((g) => [g, { dl: 0, open: 0 }]))
  for (const r of body.days) {
    const cell = byDay.get(r.day)
    if (cell) {
      if (r.event === 'pv') cell.pv += r.n
      else if (r.event === 'open') cell.open += r.n
      else if (r.event === 'dl.start') cell.dl += r.n
      else if (r.event === 'dl.fail' || r.event === 'open.fail') cell.fail += r.n
    }
    if (r.day < from || r.day > to) continue
    if (r.event === 'dl.fail' && DL_GROUP[r.dim]) groups.get(DL_GROUP[r.dim])!.dl += r.n
    if (r.event === 'open.fail' && OPEN_GROUP[r.dim]) groups.get(OPEN_GROUP[r.dim])!.open += r.n
  }

  const failing = new Map<string, { dlFail: number; openFail: number }>()
  const opens = new Map<string, number>()
  const downloads = new Map<string, number>()
  for (const r of body.books) {
    if (r.event === 'dl.fail' || r.event === 'open.fail') {
      const f = failing.get(r.book) ?? { dlFail: 0, openFail: 0 }
      if (r.event === 'dl.fail') f.dlFail += r.n
      else f.openFail += r.n
      failing.set(r.book, f)
    } else if (r.event === 'open') {
      opens.set(r.book, (opens.get(r.book) ?? 0) + r.n)
    } else if (r.event === 'dl.start') {
      downloads.set(r.book, (downloads.get(r.book) ?? 0) + r.n)
    }
  }

  const topFailing = [...failing.entries()]
    .filter(([, f]) => f.dlFail + f.openFail > 0)
    .sort(([a, fa], [b, fb]) => fb.dlFail + fb.openFail - (fa.dlFail + fa.openFail) || (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, TOP_N)
    .map(([book, f]) => ({ book, title: titles.get(book) ?? null, dlFail: f.dlFail, openFail: f.openFail }))

  return {
    totals,
    prevTotals,
    series: [...byDay.entries()].map(([day, v]) => ({ day, ...v })),
    funnel: [totals.pv, totals.open, totals.dlStart, totals.dlOk],
    failReasons: GROUPS.map((group) => ({ group, ...groups.get(group)! })),
    topFailing,
    topOpen: topN(opens, titles),
    topDownload: topN(downloads, titles),
  }
}
