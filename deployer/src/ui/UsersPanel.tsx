import type { SiteSummary } from '../site-summary'
import { isoWeek } from '../../../src/stats/site-model'
import { ChangedValue } from './LineChart'

/* M1a: dim transition, only once a first load has data (the first-load placeholder does not animate). */
const M1A_RELOAD = 'transition-opacity duration-(--dur-fast) ease-(--ease-out)'
const CARD = 'rounded-xl border border-line bg-surface-2 p-4'
const TH = 'px-2 py-2 text-left font-medium text-ink-muted'
const TH_NUM = 'px-2 py-2 text-right font-medium text-ink-muted'
const TD = 'px-2 py-2 tabular-nums'
const TD_NUM = 'px-2 py-2 text-right tabular-nums'
const CHART_ID = 'users-hatch'
const ACCOUNT_LINK = 'https://dash.cloudflare.com/?to=/:account/web-analytics'
const NOTE =
  'Ghi chú: số ước tính — xoá dữ liệu trình duyệt = người mới, 2 trình duyệt = 2 người, Safari có thể tự xoá sau 7 ngày không vào.'

const RET_WEEKS = [1, 2, 4, 8] as const

export interface UsersPanelProps {
  /** `summary.users` of the shared summary; null until the first load succeeds. */
  users: SiteSummary['users'] | null
  /** `summary.cohorts`, newest first; null until the first load succeeds. */
  cohorts: SiteSummary['cohorts'] | null
  /** Last day of the shared range (`to`), `yyyy-mm-dd`. Drives the DAU/WAU/MAU labels. */
  to: string
  /** Today in Vietnam, `yyyy-mm-dd`. A week or month whose last day is not before it is "(đang chạy)". */
  today: string
  /** No row inside the range: tiles show 0; chart and cohort table are hidden, note and link stay. */
  empty: boolean
  /** The shared request is in flight. */
  loading: boolean
  /** The shared request failed; the banner is rendered by the shell, this panel only dims. */
  error: string | null
  /** Browser is online; offline dims the panel like an error. */
  online: boolean
}

/** Shade step of a cohort cell (M4), by whole-percent share. */
interface Shade {
  cls: string
  level: string
}

const NO_SHADE: Shade = { cls: 'text-ink-muted', level: 'none' }

function shadeOf(ret: number | null): Shade {
  if (ret === null) return NO_SHADE
  const p = Math.round(ret * 100)
  if (p >= 50) return { cls: 'bg-accent/70 text-on-accent', level: '5' }
  if (p >= 35) return { cls: 'bg-accent/50 text-on-accent', level: '4' }
  if (p >= 20) return { cls: 'bg-accent/35 text-ink', level: '3' }
  if (p >= 10) return { cls: 'bg-accent/20 text-ink', level: '2' }
  return { cls: 'bg-accent/10 text-ink', level: '1' }
}

const fmt = (n: number) => n.toLocaleString('vi-VN')

/** `yyyy-mm-dd` → `dd/mm/yyyy`. */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

const DAY_MS = 86_400_000

function utc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d)
}

function isoOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

/** Sunday that ends the ISO week containing `day`. */
function weekEnd(day: string): string {
  const t = utc(day)
  const monFirst = (new Date(t).getUTCDay() + 6) % 7
  return isoOf(t + (6 - monFirst) * DAY_MS)
}

/** Last day of the calendar month containing `day`. */
function monthEnd(day: string): string {
  const [y, m] = day.split('-').map(Number) as [number, number, number]
  return isoOf(Date.UTC(y, m, 0))
}

/** Zero-filled stand-in for the tiles when there is no data (empty range or first load). */
const ZERO_USERS: SiteSummary['users'] = { dau: 0, wau: 0, mau: 0, newShare: null, daily: [] }

/**
 * Người dùng (ước tính) panel (W3): DAU, WAU, MAU and new-share tiles, a stacked new/returning
 * bar chart per day, the cohort retention table and the estimate note with the Cloudflare link.
 * It makes no request: the shell fetches once and feeds `users` and `cohorts` from the same summary.
 */
export function UsersPanel({ users, cohorts, to, today, empty, loading, error, online }: UsersPanelProps) {
  const pending = users === null && loading && !empty
  const u = empty || users === null ? ZERO_USERS : users
  const rows = empty || cohorts === null ? [] : cohorts
  const showCharts = !empty && users !== null
  const dim = users !== null && (loading || error !== null || !online)
  const value = (v: string) => (pending ? '…' : v)

  const newPct = u.newShare === null ? null : Math.round(u.newShare * 100)
  const retPct = newPct === null ? null : 100 - newPct
  const week = isoWeek(to).split('-W')[1]
  const month = Number(to.slice(5, 7))
  const weekRunning = weekEnd(to) >= today
  const monthRunning = monthEnd(to) >= today
  const running = (on: boolean) => (on ? <span class="ml-1 text-fluid-sm text-ink-muted">(đang chạy)</span> : null)

  const max = Math.max(1, ...u.daily.map((d) => d.new + d.returning))
  const step = 4
  const H = 100

  return (
    <section
      data-testid="users-panel"
      aria-busy={loading}
      class="grid min-w-0 content-start gap-4"
    >
      <h3 class="font-serif text-fluid-lg font-semibold">Người dùng (ước tính)</h3>

      <div
        data-testid="users-body"
        class={`grid min-w-0 content-start gap-4 ${dim ? 'opacity-60' : 'opacity-100'} ${users !== null ? M1A_RELOAD : ''}`}
      >
        <dl data-testid="users-tiles" class="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div data-testid="tile-dau" class={CARD}>
            <dt class="text-fluid-sm text-ink-muted">Hoạt động {dayLabel(to).slice(0, 5)}</dt>
            <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
              <ChangedValue text={value(fmt(u.dau))} index={0} />
            </dd>
          </div>
          <div data-testid="tile-wau" class={CARD}>
            <dt class="text-fluid-sm text-ink-muted">
              Tuần {week}
              {running(weekRunning)}
            </dt>
            <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
              <ChangedValue text={value(fmt(u.wau))} index={1} />
            </dd>
          </div>
          <div data-testid="tile-mau" class={CARD}>
            <dt class="text-fluid-sm text-ink-muted">
              Tháng {month}
              {running(monthRunning)}
            </dt>
            <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
              <ChangedValue text={value(fmt(u.mau))} index={2} />
            </dd>
          </div>
          <div data-testid="tile-new-share" class={CARD}>
            <dt class="text-fluid-sm text-ink-muted">Mới và quay lại</dt>
            <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
              <ChangedValue text={value(`Mới ${newPct === null ? '—' : `${newPct} %`}`)} index={3} />{' '}
              <ChangedValue
                text={value(`Quay lại ${retPct === null ? '—' : `${retPct} %`}`)}
                index={3}
                class="text-fluid-sm text-ink-muted"
              />
            </dd>
          </div>
        </dl>

        {pending && <div class="h-48 rounded-lg bg-line/40 lg:h-64" aria-hidden="true" />}

        {showCharts && (
          <div data-testid="users-split" class="grid min-w-0 content-start gap-4 lg:grid-cols-2">
            <div data-testid="users-chart" class="grid min-w-0 content-start gap-2">
              <h4 class="font-serif text-fluid-base font-semibold">Mới và quay lại theo ngày</h4>
              <ul class="flex flex-wrap gap-4 text-fluid-sm">
                <li class="inline-flex items-center gap-2">
                  <svg aria-hidden="true" class="size-4" viewBox="0 0 16 16">
                    <rect width="16" height="16" class="fill-accent/35" />
                    <rect width="16" height="16" fill={`url(#${CHART_ID})`} />
                  </svg>
                  Mới
                </li>
                <li class="inline-flex items-center gap-2">
                  <svg aria-hidden="true" class="size-4" viewBox="0 0 16 16">
                    <rect width="16" height="16" class="fill-accent" />
                  </svg>
                  Quay lại
                </li>
              </ul>
              <svg
                role="img"
                aria-label="Người dùng mới và quay lại theo ngày"
                viewBox={`0 0 ${Math.max(1, u.daily.length) * step} ${H}`}
                preserveAspectRatio="none"
                class="h-40 w-full lg:h-64"
              >
                <defs>
                  <pattern id={CHART_ID} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="4" class="stroke-on-accent" stroke-width="1" />
                  </pattern>
                </defs>
                {u.daily.map((d, i) => {
                  const hr = (d.returning / max) * H
                  const hn = (d.new / max) * H
                  const x = i * step
                  return (
                    <g key={d.day} data-testid={`bar-${d.day}`}>
                      <rect x={x} y={H - hr} width={3} height={hr} class="fill-accent" />
                      <rect x={x} y={H - hr - hn} width={3} height={hn} class="fill-accent/35" />
                      <rect x={x} y={H - hr - hn} width={3} height={hn} fill={`url(#${CHART_ID})`} />
                    </g>
                  )
                })}
              </svg>
              <table class="sr-only">
                <caption>Người dùng mới và quay lại theo ngày</caption>
                <thead>
                  <tr>
                    <th scope="col">Ngày</th>
                    <th scope="col">Mới</th>
                    <th scope="col">Quay lại</th>
                  </tr>
                </thead>
                <tbody>
                  {u.daily.map((d) => (
                    <tr key={d.day}>
                      <td>{dayLabel(d.day)}</td>
                      <td>{fmt(d.new)}</td>
                      <td>{fmt(d.returning)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <section class="grid min-w-0 content-start gap-2">
              <h4 class="font-serif text-fluid-base font-semibold">Giữ chân theo tuần</h4>
              <div class="overflow-x-auto">
                <table class="w-full text-fluid-sm">
                  <caption class="sr-only">Tỉ lệ quay lại theo tuần đầu tiên</caption>
                  <thead>
                    <tr class="border-b border-line">
                      <th scope="col" class={TH}>
                        Tuần đầu
                      </th>
                      <th scope="col" class={TH_NUM}>
                        Mới
                      </th>
                      {RET_WEEKS.map((k) => (
                        <th key={k} scope="col" class={TH_NUM}>
                          Tuần {k}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c) => (
                      <tr key={c.week} class="border-b border-line">
                        <td class={TD}>{c.week}</td>
                        <td class={TD_NUM}>{fmt(c.size)}</td>
                        {RET_WEEKS.map((k) => {
                          const r = c.ret[k]
                          const sh = shadeOf(r)
                          return (
                            <td
                              key={k}
                              data-testid={`cohort-${c.week}-${k}`}
                              data-level={sh.level}
                              class={`${TD_NUM} ${sh.cls} transition-colors duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none`}
                            >
                              {r === null ? '—' : `${Math.round(r * 100)} %`}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>

      <p data-testid="users-note" class="text-fluid-sm text-ink-muted">
        {NOTE}
      </p>
      <p>
        <a
          href={ACCOUNT_LINK}
          target="_blank"
          rel="noopener"
          class="inline-flex min-h-11 items-center gap-1 text-fluid-sm font-medium text-accent underline underline-offset-4"
        >
          Mở Cloudflare Web Analytics{' '}
          <span aria-hidden="true">↗</span>
          <span class="sr-only">(mở tab mới)</span>
        </a>
      </p>
    </section>
  )
}
