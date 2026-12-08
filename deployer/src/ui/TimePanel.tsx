import { useState } from 'preact/hooks'
import type { SiteSummary } from '../site-summary'
import type { SiteHourRow } from '../types'
import { BarChart } from './BarChart'

/* M7: new data dims the body (M1a opacity, as UsersPanel) and then the new values show; reduced motion = instant. */
const M1A_RELOAD = 'transition-opacity duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none'
/* M7 heat cells: background colour only, fast token; reduced motion = instant colour. */
const HEAT = 'transition-colors duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none'
const CARD = 'grid min-w-0 content-start gap-2'
const TH_ROW = 'sticky left-0 bg-surface-2 px-2 py-1 text-left font-medium text-ink-muted'
const TH_HOUR = 'px-1 py-1 text-center font-medium tabular-nums text-ink-muted'
const TD_HEAT = 'px-1 py-1 text-center text-xs tabular-nums'

const GRID_CAPTION = 'Lượt xem theo giờ và thứ'
const BAR_TITLE = 'Lượt xem trung bình theo thứ'
const EMPTY = 'Chưa có số liệu'

/** Grid rows, Monday first; `wd` 0 is Sunday (strftime('%w')), as in `SiteHourRow`. */
const WEEK_ROWS: { wd: number; label: string }[] = [
  { wd: 1, label: 'T2' },
  { wd: 2, label: 'T3' },
  { wd: 3, label: 'T4' },
  { wd: 4, label: 'T5' },
  { wd: 5, label: 'T6' },
  { wd: 6, label: 'T7' },
  { wd: 0, label: 'CN' },
]

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'))

export interface TimePanelProps {
  /** `summary.time.byWeekday` (Monday first, avg page views per weekday); null until the first load succeeds. */
  weekday: SiteSummary['time']['byWeekday'] | null
  /** `body.hours` of the shared stats body: Σ pv.hour by weekday and hour over the range. Raw counts; null until the first load. */
  hours: SiteHourRow[] | null
  /** No row inside the range: the bars and grid are replaced by "Chưa có số liệu". */
  empty: boolean
  /** The shared request is in flight. */
  loading: boolean
  /** The shared request failed; the banner is rendered by the shell, this panel only dims. */
  error: string | null
  /** Browser is online; offline dims the panel like an error. */
  online: boolean
}

/** Heat step of a cell by its share of the max cell (ui.md W2, cohort scale). */
function heatOf(share: number): string {
  const p = Math.round(share * 100)
  if (p >= 50) return 'bg-accent/70 text-on-accent'
  if (p >= 35) return 'bg-accent/50 text-on-accent'
  if (p >= 20) return 'bg-accent/35 text-ink'
  if (p >= 10) return 'bg-accent/20 text-ink'
  return 'bg-accent/10 text-ink'
}

const fmt = (n: number) => n.toLocaleString('vi-VN')

/**
 * Thời điểm panel (W2): weekday average bars and the hour × weekday heat grid.
 * Props only: it makes no request; the shell feeds `weekday` and `hours` from the shared summary.
 */
export function TimePanel({ weekday, hours, empty, loading, error, online }: TimePanelProps) {
  const [highlight, setHighlight] = useState<number | null>(null)
  const pending = weekday === null && loading && !empty
  const dim = weekday !== null && (loading || error !== null || !online)
  const showBody = weekday !== null && !empty

  const counts = new Map<string, number>()
  for (const r of hours ?? []) {
    const key = `${r.wd}|${r.hour}`
    counts.set(key, (counts.get(key) ?? 0) + r.n)
  }
  const max = Math.max(1, ...Array.from(counts.values()))

  return (
    <section data-testid="time-panel" aria-busy={loading} class="grid min-w-0 content-start gap-4">
      <h3 class="font-serif text-fluid-lg font-semibold">Thời điểm</h3>

      {pending && <div class="h-48 rounded-lg bg-line/40 lg:h-64" aria-hidden="true" />}

      {empty && <p class="text-fluid-base text-ink-muted">{EMPTY}</p>}

      {showBody && (
        <div
          data-testid="time-body"
          class={`grid min-w-0 content-start gap-4 ${dim ? 'opacity-60' : 'opacity-100'} ${M1A_RELOAD}`}
        >
          <div data-testid="time-split" class="grid min-w-0 content-start gap-6 lg:grid-cols-[1fr_2fr]">
            <div data-testid="time-weekday" class={CARD}>
              <h4 class="font-serif text-fluid-base font-semibold">Thời điểm trong tuần</h4>
              <BarChart
                values={weekday.map((w) => ({ label: w.label, value: w.avg }))}
                title={BAR_TITLE}
                highlightIndex={highlight}
                onHighlight={setHighlight}
                format={fmt}
              />
            </div>

            <div data-testid="time-grid" class={CARD}>
              <h4 class="font-serif text-fluid-base font-semibold">Giờ × thứ</h4>
              <div tabIndex={0} role="region" aria-label={GRID_CAPTION} class="relative overflow-x-auto">
                <table aria-label={GRID_CAPTION} class="border-separate border-spacing-0 text-fluid-sm">
                  <thead>
                    <tr>
                      <th scope="col" class="sr-only">
                        Thứ
                      </th>
                      {HOURS.map((h) => (
                        <th key={h} scope="col" class={TH_HOUR}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {WEEK_ROWS.map((row) => (
                      <tr key={row.wd}>
                        <th scope="row" class={TH_ROW}>
                          {row.label}
                        </th>
                        {HOURS.map((h) => {
                          const n = counts.get(`${row.wd}|${h}`) ?? 0
                          const title = `${row.label} ${h} h: ${fmt(n)}`
                          return (
                            <td key={h} title={title} class={`${TD_HEAT} ${HEAT} ${heatOf(n / max)}`}>
                              <span class="sr-only">{fmt(n)}</span>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
