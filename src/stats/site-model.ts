// Pure site-analytics model. No I/O, no Dexie. `now` is epoch ms.

export type Screen = 'library' | 'book' | 'read' | 'request' | 'settings' | 'donate'
export type DlReason = 'offline' | 'network' | 'not-found' | 'server' | 'http' | 'invalid' | 'cancelled' | 'quota' | 'other'
export type OpenReason = 'offline' | 'download' | 'not-found' | 'corrupt' | 'other'
export type AppMode = 'standalone' | 'browser'
export type SiteEvent = 'pv' | 'open' | 'open.fail' | 'dl.start' | 'dl.ok' | 'dl.fail'
  | 'app.error' | 'user.active' | 'user.new' | 'user.week' | 'user.month'
  | 'pv.hour' | 'pv.offline' | 'view' | 'user.mode' | 'user.ver'
  | 'search' | 'search.zero' | 'request' | 'report'
export interface SiteCount { day: string; event: SiteEvent; book: string /* '' or slug */; dim: string; n: number }
export interface UserState { first: string; day: string; week: string; month: string }

const VN_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

/** Slug: lowercase words joined by single hyphens, 1–120 chars (length via lookahead). */
export const BOOK_SLUG: RegExp = /^(?=.{1,120}$)[a-z0-9]+(?:-[a-z0-9]+)*$/

/** YYYY-MM-DD of the Vietnam (UTC+7) calendar day containing `ms`. */
export function vnDay(ms: number): string {
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10)
}

/** ISO 8601 week of a YYYY-MM-DD day, as 'YYYY-Www' (Monday start). */
export function isoWeek(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const date = Date.UTC(y, m - 1, d)
  const dayNum = (new Date(date).getUTCDay() + 6) % 7 // Mon = 0 … Sun = 6
  const thursday = date + (3 - dayNum) * DAY_MS // the ISO week belongs to the year of its Thursday
  const thu = new Date(thursday)
  const year = thu.getUTCFullYear()
  const jan1 = Date.UTC(year, 0, 1)
  const week = Math.floor((thursday - jan1) / DAY_MS / 7) + 1
  return `${year}-W${String(week).padStart(2, '0')}`
}

/** App version `x.y.z`, each part 1–3 digits (design.md, `user.ver`). */
export const VERSION_RE: RegExp = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/

const DOMAIN_RE = /\.\w{2,}\b/
const WWW_RE = /www\./i
const DIGIT_RE = /\p{Nd}/gu
const NOT_TERM_CHAR_RE = /[^\p{L}\p{M}\p{Nd} ]/gu

/** Vietnam hour '00'..'23' of an epoch-ms instant (UTC+7). */
export function vnHour(ms: number): string {
  return String(new Date(ms + VN_OFFSET_MS).getUTCHours()).padStart(2, '0')
}

/**
 * Zero-result term guard (decision 0014, design.md). Returns the normalised term, or '' when the
 * raw text is rejected. Identical in behaviour to `guardTerm` in `worker/src/tally.ts`.
 */
export function guardTerm(raw: string): string {
  if (raw.includes('@') || raw.includes('://') || WWW_RE.test(raw) || DOMAIN_RE.test(raw)) {
    return ''
  }
  const text = raw
    .normalize('NFC')
    .toLocaleLowerCase('vi')
    .replace(NOT_TERM_CHAR_RE, ' ')
    .replace(/ +/g, ' ')
    .trim()
  if ((text.match(DIGIT_RE) ?? []).length >= 3) return ''
  const words = text === '' ? [] : text.split(' ')
  if (words.length > 6) return ''
  if (words.some((w) => [...w].length > 20)) return ''
  const length = [...text].length
  if (length < 2 || length > 40) return ''
  return text
}

/** 'YYYY-MM' of a YYYY-MM-DD day. */
export function monthOf(day: string): string {
  return day.slice(0, 7)
}

export function queueKey(c: Omit<SiteCount, 'n'>): string {
  return `${c.day}|${c.event}|${c.book}|${c.dim}`
}

/**
 * User flags (design.md, AC15–AC18). Returns the new state and the counts to add,
 * or null when nothing is to be counted (already touched today, or clock moved back).
 * With `ctx` (P2) also counts `user.mode` and, when the version matches `VERSION_RE`, `user.ver`,
 * after the P1 counts. Without `ctx` the counts are the P1 counts.
 */
export function userTouch(
  s: UserState | null,
  now: number,
  ctx?: { mode: AppMode; version: string },
): { state: UserState; counts: SiteCount[] } | null {
  const today = vnDay(now)
  if (s && today <= s.day) return null

  const first = s ? s.first : today
  const week = isoWeek(today)
  const month = monthOf(today)
  const base = { day: today, book: '' }
  const counts: SiteCount[] = []
  if (!s) counts.push({ ...base, event: 'user.new', dim: '', n: 1 })
  counts.push({ ...base, event: 'user.active', dim: '', n: 1 })
  if (!s || week !== s.week) counts.push({ ...base, event: 'user.week', dim: isoWeek(first), n: 1 })
  if (!s || month !== s.month) counts.push({ ...base, event: 'user.month', dim: '', n: 1 })
  if (ctx) {
    counts.push({ ...base, event: 'user.mode', dim: ctx.mode, n: 1 })
    if (VERSION_RE.test(ctx.version)) counts.push({ ...base, event: 'user.ver', dim: ctx.version, n: 1 })
  }

  return { state: { first, day: today, week, month }, counts }
}

/** Name / kind of an unknown thrown value; detected structurally to avoid importing the error classes. */
function errOf(e: unknown): { name: string; kind: string | undefined } | null {
  if (typeof e !== 'object' || e === null) return null
  const name = (e as { name?: unknown }).name
  const kind = (e as { kind?: unknown }).kind
  return typeof name === 'string' ? { name, kind: typeof kind === 'string' ? kind : undefined } : null
}

const SOURCE_REASONS: ReadonlySet<string> = new Set(['not-found', 'server', 'http', 'invalid'])

/** Reason for a failed user-started download (design.md, "Reasons (download)"). */
export function downloadReason(e: unknown, online: boolean): DlReason {
  const x = errOf(e)
  if (!x) return 'other'
  if (x.name === 'AbortError') return 'cancelled'
  if (x.name === 'QuotaExceededError') return 'quota'
  if (x.name === 'TypeError') return online ? 'network' : 'offline' // fetch/CORS failure
  if (x.name === 'SourceError') {
    if (x.kind === 'network') return online ? 'network' : 'offline'
    if (x.kind !== undefined && SOURCE_REASONS.has(x.kind)) return x.kind as DlReason
  }
  return 'other'
}

/** Reason for a failed open (design.md, "Reasons (open)"). `stage` is where the open failed. */
export function openReason(stage: 'get' | 'parse' | 'other', e: unknown): OpenReason {
  if (stage === 'parse') return 'corrupt'
  if (stage === 'other') return 'other'
  const x = errOf(e)
  if (!x || x.name !== 'CacheError') return 'other'
  if (x.kind === 'offline') return 'offline'
  if (x.kind === 'not-found') return 'not-found'
  return 'download'
}
