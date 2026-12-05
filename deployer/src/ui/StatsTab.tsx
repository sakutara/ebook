import { useEffect, useState } from 'preact/hooks'
import { AdminError, createAdminClient, type AdminClient } from '../admin-client'
import { summarize, type ListenSummary } from '../listen-summary'
import type { ListenStats } from '../types'
import { defaultStore, type DeployerStore } from './store-ref'

export interface StatsTabProps {
  store?: DeployerStore
  createClient?: (baseUrl: string, token: string) => AdminClient
}

/** Default window on first open, and the 2nd preset; the other preset is 7 days. */
const WINDOW_DAYS = 30
const PRESET_DAYS = [7, 30] as const

/** Button colour is the only change on press (M1): colour tokens only, no raw durations. */
const BUTTON = 'min-h-11 cursor-pointer rounded-full border px-4 text-fluid-sm font-medium transition-colors duration-(--dur-fast) ease-(--ease-out)'
const BUTTON_ON = 'border-accent bg-accent text-on-accent'
const BUTTON_OFF = 'border-line bg-surface-2 text-ink-muted hover:text-ink'
const INPUT = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-fluid-base text-ink'
const CARD = 'rounded-xl border border-line bg-surface-2 p-4'
const TH = 'px-2 py-2 text-left font-medium text-ink-muted'
const TD = 'px-2 py-2 tabular-nums'

interface Range {
  from: string
  to: string
}

interface Loaded {
  summary: ListenSummary
  empty: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')

/** Local calendar date as `yyyy-mm-dd`. */
function isoOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** `iso` moved by `delta` days, computed in UTC so no DST shift is possible. */
function shift(iso: string, delta: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + delta)).toISOString().slice(0, 10)
}

/** The last `days` days, today included. */
function presetRange(days: number): Range {
  const to = isoOf(new Date())
  return { from: shift(to, -(days - 1)), to }
}

/** `yyyy-mm-dd` → `dd/mm/yyyy`. */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function pct(ratio: number): string {
  return `${Math.round(ratio * 100)} %`
}

function errorText(e: unknown): string {
  if (e instanceof AdminError) {
    if (e.kind === 'http' && e.status === 503) return 'Thống kê chưa sẵn sàng (D1)'
    if (e.kind === 'http' && e.status === 400) return 'Khoảng ngày không hợp lệ (tối đa 366 ngày)'
    return e.message
  }
  return e instanceof Error ? e.message : 'Lỗi không xác định'
}

/** Thống kê tab: listen sessions for a date range from `GET /admin/listen-stats` (W1, W1a to W1d). */
export function StatsTab({ store = defaultStore, createClient = createAdminClient }: StatsTabProps) {
  const conn = store.conn.value
  const connected = conn.state === 'ok'
  const [range, setRange] = useState<Range>(() => presetRange(WINDOW_DAYS))
  const [preset, setPreset] = useState<number | null>(WINDOW_DAYS)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function load(r: Range) {
    setLoading(true)
    setError(null)
    try {
      const client = createClient(conn.baseUrl, conn.token)
      const body: ListenStats = await client.listenStats(r.from, r.to)
      const titles = new Map(store.catalog.value.map((b) => [b.id, b.title]))
      setLoaded({
        summary: summarize(body.rows, titles, { from: body.from, to: body.to }),
        empty: body.rows.length === 0,
      })
    } catch (e) {
      setLoaded(null)
      setError(errorText(e))
    } finally {
      setLoading(false)
    }
  }

  // First open (and the first connection while open) loads the last 30 days; no request while not connected.
  useEffect(() => {
    if (connected) void load(presetRange(WINDOW_DAYS))
  }, [connected])

  function onSubmit(e: Event) {
    e.preventDefault()
    if (connected && !loading) void load(range)
  }

  function pressPreset(days: number) {
    const r = presetRange(days)
    setRange(r)
    setPreset(days)
    void load(r)
  }

  const s = loaded?.summary
  const tiles: [string, string][] = [
    ['Phiên', loading ? '…' : s ? s.totals.sessions.toLocaleString('vi-VN') : '0'],
    ['Phút', loading ? '…' : s ? s.totals.minutes.toLocaleString('vi-VN') : '0'],
    ['Nhạc nền', loading ? '…' : s ? pct(s.totals.musicRatio) : '0 %'],
    ['Chuông', loading ? '…' : s ? pct(s.totals.jingleRatio) : '0 %'],
  ]
  const showResults = !loading && s !== undefined && !loaded?.empty

  return (
    <div class="grid min-w-0 content-start gap-4" aria-busy={loading}>
      <form class="grid gap-3 rounded-xl border border-line p-4" onSubmit={onSubmit}>
        <h2 class="font-serif text-fluid-lg font-semibold">Khoảng ngày</h2>
        <div class="grid grid-cols-2 gap-3">
          <label class="grid gap-1 text-fluid-sm text-ink-muted">
            Từ ngày
            <input
              type="date"
              class={INPUT}
              value={range.from}
              max={range.to}
              disabled={!connected}
              onInput={(e) => {
                setRange({ ...range, from: (e.currentTarget as HTMLInputElement).value })
                setPreset(null)
              }}
            />
          </label>
          <label class="grid gap-1 text-fluid-sm text-ink-muted">
            Đến ngày
            <input
              type="date"
              class={INPUT}
              value={range.to}
              min={range.from}
              disabled={!connected}
              onInput={(e) => {
                setRange({ ...range, to: (e.currentTarget as HTMLInputElement).value })
                setPreset(null)
              }}
            />
          </label>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          {PRESET_DAYS.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={preset === days}
              disabled={!connected || loading}
              onClick={() => pressPreset(days)}
              class={`${BUTTON} ${preset === days ? BUTTON_ON : BUTTON_OFF}`}
            >
              {`${days} ngày`}
            </button>
          ))}
          <button
            type="submit"
            disabled={!connected || loading}
            class={`${BUTTON} ${BUTTON_ON}`}
          >
            Xem
          </button>
        </div>
      </form>

      {!connected && <p class="text-fluid-sm text-ink-muted">Kết nối Worker để xem thống kê</p>}

      {error !== null && (
        <p role="alert" class="rounded-lg bg-danger-soft px-3 py-2 text-fluid-sm text-danger">
          {error}
        </p>
      )}

      {connected && error === null && (
        <>
          <dl class="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {tiles.map(([label, value]) => (
              <div key={label} class={CARD}>
                <dt class="text-fluid-sm text-ink-muted">{label}</dt>
                <dd class="font-serif text-fluid-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          {!loading && loaded?.empty && (
            <p class="text-fluid-base text-ink-muted">Chưa có phiên nghe nào trong khoảng này</p>
          )}

          {showResults && s && (
            <p class="text-fluid-sm text-ink-muted">
              {`Engine: TinyVoca ${pct(s.totals.engines.tinyvoca / s.totals.sessions)} · Hệ thống ${pct(s.totals.engines.system / s.totals.sessions)}`}
            </p>
          )}

          {showResults && s && (
            <div class="grid gap-4 lg:grid-cols-2">
              <section class="grid min-w-0 content-start gap-2">
                <h2 class="font-serif text-fluid-lg font-semibold">Theo ngày</h2>
                <div class="overflow-x-auto">
                  <table class="w-full text-fluid-sm">
                    <caption class="sr-only">Phiên nghe theo ngày</caption>
                    <thead>
                      <tr class="border-b border-line">
                        <th scope="col" class={TH}>Ngày</th>
                        <th scope="col" class={TH}>Phiên</th>
                        <th scope="col" class={TH}>Phút</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...s.perDay].reverse().map((d) => (
                        <tr key={d.day} class="border-b border-line">
                          <td class={TD}>{dayLabel(d.day)}</td>
                          <td class={TD}>{d.sessions.toLocaleString('vi-VN')}</td>
                          <td class={TD}>{d.minutes.toLocaleString('vi-VN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section class="grid min-w-0 content-start gap-2">
                <h2 class="font-serif text-fluid-lg font-semibold">Top 10 truyện</h2>
                <div class="overflow-x-auto">
                  <table class="w-full text-fluid-sm">
                    <caption class="sr-only">10 truyện nghe nhiều nhất</caption>
                    <thead>
                      <tr class="border-b border-line">
                        <th scope="col" class={TH}>Truyện</th>
                        <th scope="col" class={TH}>Phút</th>
                        <th scope="col" class={TH}>Phiên</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.topBooks.map((b, i) => (
                        <tr key={b.book} class="border-b border-line">
                          <td class={TD}>{`${i + 1}. ${b.title ?? b.book}`}</td>
                          <td class={TD}>{b.minutes.toLocaleString('vi-VN')}</td>
                          <td class={TD}>{b.sessions.toLocaleString('vi-VN')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}
