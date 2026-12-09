import type { SiteStatsBody } from './types'
import { isoWeek, monthOf } from '../../src/stats/site-model'

/** A top-books row: `n` is the event count for that book over the range. */
export interface TopRow {
  book: string
  /** null when the slug is not in the deployer catalog (UI shows "khác (<slug>)"). */
  title: string | null
  n: number
}

/**
 * One row of the combined top-books table (ui.md W5): a book with any count in the range.
 * `downloads` = dl.ok; `failures` = dl.fail + open.fail; `listens` = listen sessions.
 */
export interface CombinedBookRow {
  book: string
  /** null when the slug is not in the deployer catalog (UI shows "khác (<slug>)"). */
  title: string | null
  views: number
  opens: number
  downloads: number
  listens: number
  failures: number
}

/** Columns of the combined books table; the UI header buttons map to these keys. */
export type BookSortKey = 'views' | 'opens' | 'downloads' | 'listens' | 'failures'

export type SortDir = 'asc' | 'desc'

/**
 * Pure: returns a new array sorted by `key` in direction `dir`. Ties are broken by slug asc
 * in both directions, so the order is stable. The input array and its rows are not mutated.
 */
export function sortCombinedBooks(
  rows: readonly CombinedBookRow[],
  key: BookSortKey,
  dir: SortDir,
): CombinedBookRow[] {
  const sign = dir === 'desc' ? -1 : 1
  return [...rows].sort((a, b) => {
    const byKey = sign * (a[key] - b[key])
    if (byKey !== 0) return byKey
    return a.book < b.book ? -1 : a.book > b.book ? 1 : 0
  })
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

export type FailGroup =
  | 'Mất mạng'
  | 'Máy chủ'
  | 'File lỗi / Hỏng'
  | 'Trình đọc / Bộ nhớ đệm'
  | 'Huỷ'
  | 'Hết bộ nhớ'
  | 'Khác'

/**
 * Pure summary of `GET /admin/site-stats` (design contract G).
 */
export interface SiteSummary {
  totals: SiteTotals
  /** null when the body has no previous period (compare line hidden). */
  prevTotals: SiteTotals | null
  /** Every day from..to inclusive, zero-filled. `dl` = download starts; `fail` = dl.fail + open.fail. */
  series: {
    day: string
    pv: number
    open: number
    dl: number
    fail: number
    requests: number
    reports: number
    searches: number
    zero: number
    /** dl.ok per day. */
    dlOk: number
    /** dl.fail per day (the `dl` part of `fail`). */
    dlFail: number
    /** open.fail per day (the `open` part of `fail`). */
    openFail: number
    /** app.error per day. */
    appError: number
    /** user.active per day (DAU of that day); 0 when none. */
    dau: number
  }[]
  /** Totals over [from, to] of `request` and `report` (device-counted on saved). */
  inbox: { requests: number; reports: number }
  device: {
    /** Σ user.mode standalone ÷ Σ user.mode; null when Σ user.mode is 0. */
    standaloneShare: number | null
    /** Σ pv.offline ÷ Σ pv; null when Σ pv is 0. */
    offlineShare: number | null
    /** Share of Σ user.ver, desc by share then version asc; top 5 then 'khác' for the rest. [] when none. */
    versions: { version: string; share: number }[]
  }
  search: {
    searches: number
    zero: number
    /** zero ÷ searches; null when searches is 0. */
    zeroRate: number | null
    /** search.zero terms with count ≥ 2, top 50 (default list). */
    terms: { term: string; n: number }[]
    /** Top 50 terms regardless of count (the "Hiện cả từ chỉ có 1 lượt" list). */
    allTerms: { term: string; n: number }[]
  }
  /** pv, open, dlStart, dlOk. */
  funnel: [number, number, number, number]
  failReasons: { group: FailGroup; dl: number; open: number }[]
  /** Top 10 books by dlFail + openFail desc, ties by slug asc. */
  topFailing: { book: string; title: string | null; dlFail: number; openFail: number }[]
  /** Top 50 detailed open.fail.detail signatures (`stage:ErrorName:message`) over [from, to]. */
  openFailDetails: { book: string; title: string | null; detail: string; n: number }[]
  /** Top 10 by open count desc, ties by slug asc. */
  topOpen: TopRow[]
  /** Top 10 by download-start count desc, ties by slug asc. */
  topDownload: TopRow[]
  /** Every book with any count (views, opens, dl.ok, listens, failures); default opens desc, ties by slug asc. */
  books: CombinedBookRow[]
  /**
   * DAU = user.active on `to`; WAU = Σ user.week over the ISO week containing `to`; MAU = Σ
   * user.month over the calendar month containing `to` (both partial if current).
   * newShare = New(to) / DAU(to), null when DAU is 0 (a fraction, 0..1).
   */
  users: {
    dau: number
    wau: number
    mau: number
    newShare: number | null
    daily: { day: string; new: number; returning: number }[]
  }
  /** Cohorts with size > 0, newest first. ret[k] = Retention(C, k) as a fraction, null when "—". */
  cohorts: { week: string; size: number; ret: Record<1 | 2 | 4 | 8, number | null> }[]
  time: {
    /** 24 entries '00'…'23'. avg = Σ pv.hour over the range ÷ days in range (0 when no days). */
    byHour: { hour: string; avg: number }[]
    /** Monday first. avg = Σ pv over that weekday in the range ÷ count of that weekday in the range (0 when none). */
    byWeekday: { wd: number; label: WeekdayLabel; avg: number }[]
  }
}

export type WeekdayLabel = 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'CN'

/** Monday first. `wd` = 0 is Sunday (strftime('%w') / getUTCDay). */
const WEEKDAY_ORDER: { wd: number; label: WeekdayLabel }[] = [
  { wd: 1, label: 'T2' },
  { wd: 2, label: 'T3' },
  { wd: 3, label: 'T4' },
  { wd: 4, label: 'T5' },
  { wd: 5, label: 'T6' },
  { wd: 6, label: 'T7' },
  { wd: 0, label: 'CN' },
]

const DAY_MS = 86_400_000
/** Cohort rows cover days up to min(VN today, to + 63) (design.md, Contracts F). */
const COHORT_SPAN_DAYS = 63
const RETENTION_WEEKS = [1, 2, 4, 8] as const

const TOP_N = 10
const VERSION_TOP_N = 5
const TERMS_TOP_N = 50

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
  download: 'Mất mạng',
  'not-found': 'Máy chủ',
  corrupt: 'File lỗi / Hỏng',
  quota: 'Hết bộ nhớ',
  idb: 'Trình đọc / Bộ nhớ đệm',
  adapter: 'Trình đọc / Bộ nhớ đệm',
  restore: 'Trình đọc / Bộ nhớ đệm',
  other: 'Khác',
}

const GROUPS: FailGroup[] = [
  'Mất mạng',
  'Máy chủ',
  'File lỗi / Hỏng',
  'Trình đọc / Bộ nhớ đệm',
  'Huỷ',
  'Hết bộ nhớ',
  'Khác',
]

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10)
}

function nextDay(day: string): string {
  return addDays(day, 1)
}

/** Monday (YYYY-MM-DD) of an ISO week key 'YYYY-Www'. */
function weekMonday(week: string): string {
  const jan4 = `${week.slice(0, 4)}-01-04`
  const dow = (new Date(`${jan4}T00:00:00Z`).getUTCDay() + 6) % 7 // Mon = 0 … Sun = 6
  return addDays(jan4, -dow + (Number(week.slice(6)) - 1) * 7)
}

function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay()
}

function timeFor(body: SiteStatsBody, from: string, to: string): SiteSummary['time'] {
  // Days in range per weekday, and the number of days in total.
  const dayCount = new Map<number, number>()
  let days = 0
  for (let d = from; d <= to; d = nextDay(d)) {
    days += 1
    const wd = weekdayOf(d)
    dayCount.set(wd, (dayCount.get(wd) ?? 0) + 1)
  }

  const hourSum = new Map<string, number>()
  for (const r of body.hours) hourSum.set(r.hour, (hourSum.get(r.hour) ?? 0) + r.n)
  const byHour = Array.from({ length: 24 }, (_, h) => {
    const hour = String(h).padStart(2, '0')
    return { hour, avg: days === 0 ? 0 : (hourSum.get(hour) ?? 0) / days }
  })

  const pvByWd = new Map<number, number>()
  for (const r of body.days) {
    if (r.event !== 'pv' || r.day < from || r.day > to) continue
    const wd = weekdayOf(r.day)
    pvByWd.set(wd, (pvByWd.get(wd) ?? 0) + r.n)
  }
  const byWeekday = WEEKDAY_ORDER.map(({ wd, label }) => {
    const count = dayCount.get(wd) ?? 0
    return { wd, label, avg: count === 0 ? 0 : (pvByWd.get(wd) ?? 0) / count }
  })

  return { byHour, byWeekday }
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

function combinedBooks(body: SiteStatsBody, titles: Map<string, string>): CombinedBookRow[] {
  const acc = new Map<string, CombinedBookRow>()
  const rowFor = (book: string): CombinedBookRow => {
    let r = acc.get(book)
    if (!r) {
      r = { book, title: titles.get(book) ?? null, views: 0, opens: 0, downloads: 0, listens: 0, failures: 0 }
      acc.set(book, r)
    }
    return r
  }
  for (const r of body.books) {
    switch (r.event) {
      case 'view': rowFor(r.book).views += r.n; break
      case 'open': rowFor(r.book).opens += r.n; break
      case 'dl.ok': rowFor(r.book).downloads += r.n; break
      case 'dl.fail':
      case 'open.fail': rowFor(r.book).failures += r.n; break
    }
  }
  for (const r of body.listens) rowFor(r.book).listens += r.sessions
  const withAnyCount = [...acc.values()].filter(
    (r) => r.views + r.opens + r.downloads + r.listens + r.failures > 0,
  )
  return sortCombinedBooks(withAnyCount, 'opens', 'desc')
}

function usersFor(body: SiteStatsBody, from: string, to: string): SiteSummary['users'] {
  const active = new Map<string, number>()
  const fresh = new Map<string, number>()
  let mau = 0
  const monthOfTo = monthOf(to)
  for (const r of body.days) {
    if (r.event === 'user.active') active.set(r.day, (active.get(r.day) ?? 0) + r.n)
    else if (r.event === 'user.new') fresh.set(r.day, (fresh.get(r.day) ?? 0) + r.n)
    else if (r.event === 'user.month' && monthOf(r.day) === monthOfTo) mau += r.n
  }
  const toWeek = isoWeek(to)
  let wau = 0
  for (const r of body.cohorts) if (isoWeek(r.day) === toWeek) wau += r.n

  const dau = active.get(to) ?? 0
  const newToday = fresh.get(to) ?? 0
  const daily: SiteSummary['users']['daily'] = []
  for (let d = from; d <= to; d = nextDay(d)) {
    const a = active.get(d) ?? 0
    const n = fresh.get(d) ?? 0
    daily.push({ day: d, new: n, returning: Math.max(0, a - n) })
  }
  return { dau, wau, mau, newShare: dau === 0 ? null : newToday / dau, daily }
}

function cohortsFor(body: SiteStatsBody, to: string, today: string): SiteSummary['cohorts'] {
  // cohort → (ISO week of day → user.week count). Only rows of the cohort's own week give size.
  const perCohort = new Map<string, Map<string, number>>()
  for (const r of body.cohorts) {
    const weeks = perCohort.get(r.cohort) ?? new Map<string, number>()
    const w = isoWeek(r.day)
    weeks.set(w, (weeks.get(w) ?? 0) + r.n)
    perCohort.set(r.cohort, weeks)
  }
  // Rows reach min(today, to + COHORT_SPAN_DAYS); a week past that end is not in the data.
  const rowsEnd = addDays(to, COHORT_SPAN_DAYS)
  const out: SiteSummary['cohorts'] = []
  for (const [week, weeks] of perCohort) {
    const size = weeks.get(week) ?? 0
    if (size <= 0) continue
    const monday = weekMonday(week)
    const ret = {} as Record<1 | 2 | 4 | 8, number | null>
    for (const k of RETENTION_WEEKS) {
      const target = addDays(monday, 7 * k)
      const targetWeek = isoWeek(target)
      const sunday = addDays(target, 6)
      // Week C+k has ended when its Sunday is before today (VN) and its rows are returned.
      const ended = sunday < today && sunday <= rowsEnd
      ret[k] = ended ? (weeks.get(targetWeek) ?? 0) / size : null
    }
    out.push({ week, size, ret })
  }
  return out.sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0))
}

export function summarizeSite(body: SiteStatsBody, titles: Map<string, string>, today: string): SiteSummary {
  const { from, to } = body
  const totals = totalsFor(body.days, from, to)
  const prevTotals = body.prev === null ? null : totalsFor(body.days, body.prev.from, body.prev.to)

  const byDay = new Map<string, SiteSummary['series'][number]>()
  for (let d = from; d <= to; d = nextDay(d))
    byDay.set(d, {
      day: d, pv: 0, open: 0, dl: 0, fail: 0, requests: 0, reports: 0, searches: 0, zero: 0,
      dlOk: 0, dlFail: 0, openFail: 0, appError: 0, dau: 0,
    })
  const groups = new Map<FailGroup, { dl: number; open: number }>(GROUPS.map((g) => [g, { dl: 0, open: 0 }]))
  for (const r of body.days) {
    const cell = byDay.get(r.day)
    if (cell) {
      if (r.event === 'pv') cell.pv += r.n
      else if (r.event === 'open') cell.open += r.n
      else if (r.event === 'dl.start') cell.dl += r.n
      else if (r.event === 'dl.fail' || r.event === 'open.fail') cell.fail += r.n
      else if (r.event === 'request') cell.requests += r.n
      else if (r.event === 'report') cell.reports += r.n
      else if (r.event === 'search') cell.searches += r.n
      else if (r.event === 'search.zero') cell.zero += r.n
      if (r.event === 'dl.ok') cell.dlOk += r.n
      else if (r.event === 'dl.fail') cell.dlFail += r.n
      else if (r.event === 'open.fail') cell.openFail += r.n
      else if (r.event === 'app.error') cell.appError += r.n
      else if (r.event === 'user.active') cell.dau += r.n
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

  const series = [...byDay.values()]
  const inbox = { requests: 0, reports: 0 }
  const search = { searches: 0, zero: 0 }
  const modes = { standalone: 0, all: 0 }
  let pvAll = 0
  let offline = 0
  const versionCount = new Map<string, number>()
  for (const r of body.days) {
    if (r.day < from || r.day > to) continue
    if (r.event === 'request') inbox.requests += r.n
    else if (r.event === 'report') inbox.reports += r.n
    else if (r.event === 'search') search.searches += r.n
    else if (r.event === 'search.zero') search.zero += r.n
    else if (r.event === 'user.mode') {
      modes.all += r.n
      if (r.dim === 'standalone') modes.standalone += r.n
    } else if (r.event === 'pv') pvAll += r.n
    else if (r.event === 'pv.offline') offline += r.n
    else if (r.event === 'user.ver') versionCount.set(r.dim, (versionCount.get(r.dim) ?? 0) + r.n)
  }
  const verTotal = [...versionCount.values()].reduce((a, b) => a + b, 0)
  const ranked = [...versionCount.entries()]
    .filter(([, n]) => n > 0)
    .sort(([va, na], [vb, nb]) => nb - na || (va < vb ? -1 : va > vb ? 1 : 0))
  const versions: SiteSummary['device']['versions'] = ranked
    .slice(0, VERSION_TOP_N)
    .map(([version, n]) => ({ version, share: n / verTotal }))
  const restN = ranked.slice(VERSION_TOP_N).reduce((a, [, n]) => a + n, 0)
  if (restN > 0) versions.push({ version: 'khác', share: restN / verTotal })

  const termRows = [...body.terms]
    .sort((a, b) => b.n - a.n || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0))
    .map(({ term, n }) => ({ term, n }))

  const openFailDetails = [...(body.openFailDetails ?? [])]
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || (a.book < b.book ? -1 : a.book > b.book ? 1 : a.detail < b.detail ? -1 : a.detail > b.detail ? 1 : 0))
    .slice(0, 50)
    .map((r) => ({ book: r.book, title: titles.get(r.book) ?? null, detail: r.detail, n: r.n }))

  return {
    totals,
    prevTotals,
    series,
    inbox,
    device: {
      standaloneShare: modes.all === 0 ? null : modes.standalone / modes.all,
      offlineShare: pvAll === 0 ? null : offline / pvAll,
      versions,
    },
    search: {
      searches: search.searches,
      zero: search.zero,
      zeroRate: search.searches === 0 ? null : search.zero / search.searches,
      terms: termRows.filter((t) => t.n >= 2).slice(0, TERMS_TOP_N),
      allTerms: termRows.slice(0, TERMS_TOP_N),
    },
    funnel: [totals.pv, totals.open, totals.dlStart, totals.dlOk],
    failReasons: GROUPS.map((group) => ({ group, ...groups.get(group)! })),
    topFailing,
    openFailDetails,
    topOpen: topN(opens, titles),
    topDownload: topN(downloads, titles),
    books: combinedBooks(body, titles),
    users: usersFor(body, from, to),
    cohorts: cohortsFor(body, to, today),
    time: timeFor(body, from, to),
  }
}
