import { useEffect, useState } from 'preact/hooks'
import { AdminError, type AdminClient } from '../admin-client'
import { summarize, type ListenSummary } from '../listen-summary'
import type { ListenStats } from '../types'
import type { DeployerStore } from './store-ref'

const CARD = 'rounded-xl border border-line bg-surface-2 p-4'
const TH = 'px-2 py-2 text-left font-medium text-ink-muted'
const TD = 'px-2 py-2 tabular-nums'

export interface ListenSectionProps {
  /** Null while the Worker is not connected: no request is made. */
  client: AdminClient | null
  store: DeployerStore
  /** Shared range from the Thống kê shell, `yyyy-mm-dd`. */
  from: string
  to: string
  /** Bumped by the shell on every range apply, so the same range reloads. */
  reloadKey: number
  /** Reports the in-flight state up to the shell (disables the range submit). */
  onBusyChange?: (busy: boolean) => void
}

interface Loaded {
  summary: ListenSummary
  empty: boolean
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

/** Nghe section: listen tiles, engine split, per-day and top 10 tables for the shared range (W1d, W2 states). */
export function ListenSection({ client, store, from, to, reloadKey, onBusyChange }: ListenSectionProps) {
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (client === null) return
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      onBusyChange?.(true)
      try {
        const body: ListenStats = await client!.listenStats(from, to)
        if (cancelled) return
        const titles = new Map(store.catalog.value.map((b) => [b.id, b.title]))
        setLoaded({
          summary: summarize(body.rows, titles, { from: body.from, to: body.to }),
          empty: body.rows.length === 0,
        })
      } catch (e) {
        if (cancelled) return
        setLoaded(null)
        setError(errorText(e))
      } finally {
        if (!cancelled) {
          setLoading(false)
          onBusyChange?.(false)
        }
      }
    }
    void load()
    return () => {
      cancelled = true
      onBusyChange?.(false)
    }
    // onBusyChange and store are stable per mount; a new range, reload or connection reloads.
  }, [client, from, to, reloadKey])

  const connected = client !== null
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
              {`Engine: TinyVoca ${pct(s.totals.engines.tinyvoca / s.totals.sessions)} · Hệ thống ${pct(s.totals.engines.system / s.totals.sessions)}${s.totals.engines.vieneu > 0 ? ` · VieNeu ${pct(s.totals.engines.vieneu / s.totals.sessions)}` : ''}`}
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
