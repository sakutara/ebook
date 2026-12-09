import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { AdminError, type AdminClient } from '../admin-client'
import { vnDay } from '../../../src/stats/site-model'
import { summarizeSite, type SiteSummary } from '../site-summary'
import type { SiteStatsBody } from '../types'
import { BarChart } from './BarChart'
import { ChangedValue, LineChart } from './LineChart'
import { TimePanel } from './TimePanel'
import { DevicePanel } from './DevicePanel'
import { SearchPanel } from './SearchPanel'
import { BooksTable } from './BooksTable'
import { dayCsv, booksCsv, dayCsvName, booksCsvName, downloadCsv } from '../csv'
import type { DeployerStore } from './store-ref'

/* M1a: dim transition, only once a first load has data (the first-load placeholder does not animate). */
const M1A_RELOAD = 'transition-opacity duration-(--dur-fast) ease-(--ease-out)'
const CARD = 'rounded-xl border border-line bg-surface-2 p-4'
const TH = 'px-2 py-2 text-left font-medium text-ink-muted'
const TH_NUM = 'px-2 py-2 text-right font-medium text-ink-muted'
const TD = 'px-2 py-2 tabular-nums'
const TD_NUM = 'px-2 py-2 text-right tabular-nums'
/* Button tokens mirror StatsTab.tsx (module-private there). M5: colour only, --dur-fast. */
const CHIP =
  'min-h-11 cursor-pointer rounded-full border px-4 text-fluid-sm font-medium transition-colors duration-(--dur-fast) ease-(--ease-out) disabled:opacity-50'
const CHIP_ON = 'border-accent bg-accent text-on-accent'
const CHIP_OFF = 'border-line bg-surface-2 text-ink-muted hover:text-ink'
const BANNER = 'flex flex-wrap items-center gap-3 rounded-lg bg-danger-soft px-3 py-2 text-fluid-sm text-danger'

const GENERIC_ERROR = 'Không tải được thống kê — kiểm tra mạng hoặc mã quản trị.'
const OFFLINE = 'Đang ngoại tuyến'

type Measure = 'pv' | 'open' | 'dl' | 'fail'
const MEASURES: { key: Measure; label: string }[] = [
  { key: 'pv', label: 'Xem trang' },
  { key: 'open', label: 'Mở' },
  { key: 'dl', label: 'Tải' },
  { key: 'fail', label: 'Lỗi' },
]

/** W1 `[Ngày | Giờ]`: Giờ shows average page views per hour; only Xem trang applies to it. */
type ChartView = 'day' | 'hour'
const VIEWS: { key: ChartView; label: string }[] = [
  { key: 'day', label: 'Ngày' },
  { key: 'hour', label: 'Giờ' },
]
const HOUR_ONLY = 'Theo giờ chỉ có lượt xem trang'
const HOUR_ONLY_ID = 'hour-only-hint'

interface HourView {
  byHour: { hour: string; avg: number }[]
  /** Highest hour; null when no page view is in the range. */
  peak: { range: string; value: number } | null
}

function hourView(byHour: { hour: string; avg: number }[]): HourView {
  let top = byHour[0]
  for (const h of byHour) if (h.avg > top.avg) top = h
  const next = String(Number(top.hour) + 1).padStart(2, '0')
  const peak = top.avg > 0 ? { range: `${top.hour}:00–${next}:00`, value: Math.round(top.avg) } : null
  return { byHour, peak }
}

function hourEmptyText(firstDay: string | null): string {
  return firstDay === null ? 'Chưa có số liệu theo giờ.' : `Chưa có số liệu theo giờ trước ngày ${dayLabel(firstDay)}`
}

export interface SiteOverviewProps {
  /** Null while the Worker is not connected: no request is made and nothing is drawn. */
  client: AdminClient | null
  /** The deployer store; its catalog gives the book titles. */
  store: DeployerStore
  /** Shared range from the Thống kê shell, `yyyy-mm-dd`. */
  from: string
  to: string
  /** Bumped by the shell on every range apply, so the same range reloads. */
  reloadKey: number
  /** Reports the in-flight state up to the shell (disables the range submit). */
  onBusyChange?: (busy: boolean) => void
  /** Reports the loaded summary (null until a load succeeds) and the load state; the shell feeds Người dùng from it. */
  onSummary?: (summary: SiteSummary | null, state: OverviewState) => void
  /** Rendered under the tiles, before the traffic chart (W3 Người dùng); shown with the body. */
  usersSlot?: ComponentChildren
}

/** Load state reported by `onSummary`. */
export interface OverviewState {
  loading: boolean
  error: string | null
  /** No row inside the range (W2c). */
  empty: boolean
}

interface Loaded {
  body: SiteStatsBody
  summary: SiteSummary
  /** No row inside the range: tiles show 0 and the start-date message replaces the chart and tables. */
  empty: boolean
}

interface DayCounts {
  pv: number
  open: number
  dlStart: number
  dlOk: number
  dlFail: number
  openFail: number
}

const ZERO: DayCounts = { pv: 0, open: 0, dlStart: 0, dlOk: 0, dlFail: 0, openFail: 0 }

/** `yyyy-mm-dd` → `dd/mm/yyyy`. */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** `yyyy-mm-dd` → `dd/mm`. */
function shortDay(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

const fmt = (n: number) => n.toLocaleString('vi-VN')

/** `part` as a whole-percent string, or "—" when there is no base. */
function pctOf(part: number, whole: number): string {
  return whole === 0 ? '—' : `${Math.round((part / whole) * 100)} %`
}

function errorText(e: unknown): string {
  if (e instanceof AdminError) {
    if (e.kind === 'http' && e.status === 503) return 'Thống kê chưa sẵn sàng (D1)'
    if (e.kind === 'auth') return e.message
  }
  return GENERIC_ERROR
}

/** Per-day counts, split by event, for the day table (the summary keeps only the chart measures). */
function dayCounts(body: SiteStatsBody): Map<string, DayCounts> {
  const out = new Map<string, DayCounts>()
  for (const r of body.days) {
    if (r.day < body.from || r.day > body.to) continue
    const c = out.get(r.day) ?? { ...ZERO }
    switch (r.event) {
      case 'pv': c.pv += r.n; break
      case 'open': c.open += r.n; break
      case 'dl.start': c.dlStart += r.n; break
      case 'dl.ok': c.dlOk += r.n; break
      case 'dl.fail': c.dlFail += r.n; break
      case 'open.fail': c.openFail += r.n; break
    }
    out.set(r.day, c)
  }
  return out
}

/** Compare line text (M2): ▲/▼ with a word for screen readers, "—" when no previous period is usable. */
function compareText(s: SiteSummary, body: SiteStatsBody) {
  const prev = s.prevTotals
  if (prev === null || body.prev === null || prev.pv === 0) {
    return (
      <>
        <span>—</span> lượt xem so với kỳ trước
      </>
    )
  }
  const change = (s.totals.pv - prev.pv) / prev.pv
  const pct = `${Math.round(Math.abs(change) * 100)} %`
  const period = `(${shortDay(body.prev.from)}–${shortDay(body.prev.to)})`
  if (change === 0) {
    return (
      <>
        {pct} <span class="sr-only">không đổi</span>lượt xem so với kỳ trước {period}
      </>
    )
  }
  const up = change > 0
  return (
    <>
      <span class={up ? 'text-accent' : 'text-danger'}>
        <span aria-hidden="true">{up ? '▲' : '▼'}</span> {pct}
      </span>{' '}
      <span class="sr-only">{up ? 'tăng' : 'giảm'} </span>lượt xem so với kỳ trước {period}
    </>
  )
}

/* M10 CSV press: colour only, --dur-fast; reduced motion = instant. */
const CSV_BTN =
  'min-h-11 rounded-lg border border-line bg-surface-2 px-4 text-fluid-sm font-medium text-ink transition-colors duration-(--dur-fast) ease-(--ease-out) hover:bg-surface active:bg-line motion-reduce:transition-none disabled:opacity-50'

function CsvButton({ testId, disabled, onClick }: { testId: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" data-testid={testId} disabled={disabled} onClick={onClick} class={CSV_BTN}>
      Tải CSV
    </button>
  )
}

/** Scrolls the highlighted day's table row into view (click or Enter on the chart). */
function scrollToHighlight(day: string | null) {
  if (day === null) return
  document.getElementById(`day-row-${day}`)?.scrollIntoView?.({ block: 'nearest' })
}

/** Funnel: each step with its share of the previous step; "—" when that step is 0. */
function Funnel({ funnel }: { funnel: SiteSummary['funnel'] }) {
  const steps = ['Xem trang', 'Mở', 'Tải', 'OK'] as const
  return (
    <div data-testid="funnel" class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-fluid-base tabular-nums">
      {steps.map((label, i) => (
        <span key={label} class="inline-flex items-baseline gap-2">
          {i > 0 && (
            <span aria-hidden="true" class="text-ink-muted">
              →
            </span>
          )}
          <span>
            {i === 0
              ? `${label} ${fmt(funnel[i])}`
              : `${label} ${fmt(funnel[i])} (${pctOf(funnel[i], funnel[i - 1])})`}
          </span>
        </span>
      ))}
    </div>
  )
}

/** M2: true two frames after `ready` turns on, false at once when it turns off. */
function useReveal(ready: boolean): boolean {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!ready) {
      setShown(false)
      return
    }
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setShown(true))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [ready])
  return ready && shown
}

/* M2 compare line: fades and rises 4 px after the --dur-base delay; hidden at once (no transition). */
const M2_SHOWN =
  'translate-y-0 opacity-100 transition-[opacity,translate] duration-(--dur-base) ease-(--ease-out) delay-(--dur-base) motion-reduce:duration-(--dur-fast) motion-reduce:translate-y-0'
const M2_HIDDEN = 'translate-y-1 opacity-0 transition-none motion-reduce:translate-y-0'

/** Reports whether the browser is online and follows the `online`/`offline` events. */
export function useOnline(): boolean {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setIsOnline(true)
    const off = () => setIsOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return isOnline
}

/**
 * Tổng quan section (W2): tiles, compare line, measure chart with day highlight, funnel,
 * failure reasons, top books and the day table for the shared range.
 */
export function SiteOverview({ client, store, from, to, reloadKey, onBusyChange, onSummary, usersSlot }: SiteOverviewProps) {
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [measure, setMeasure] = useState<Measure>('pv')
  const [highlight, setHighlight] = useState<string | null>(null)
  const [view, setView] = useState<ChartView>('day')
  const [hourIndex, setHourIndex] = useState<number | null>(null)
  const shownMeasure: Measure = view === 'hour' ? 'pv' : measure
  const online = useOnline()

  useEffect(() => {
    if (client === null || !online) return
    const c = client
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      onBusyChange?.(true)
      try {
        const body = await c.siteStats(from, to)
        if (cancelled) return
        const titles = new Map(store.catalog.value.map((b) => [b.id, b.title]))
        setLoaded({
          body,
          summary: summarizeSite(body, titles, vnDay(Date.now())),
          empty: !body.days.some((r) => r.day >= body.from && r.day <= body.to),
        })
      } catch (e) {
        if (cancelled) return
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
    // onBusyChange and store are stable per mount; a new range, reload, retry or connection reloads.
  }, [client, from, to, reloadKey, attempt, online])

  const retry = () => setAttempt((n) => n + 1)
  const series = useMemo(
    () => (loaded === null ? [] : loaded.summary.series.map((s) => ({ day: s.day, value: s[measure] }))),
    [loaded, measure],
  )
  const counts = useMemo(() => (loaded === null ? new Map<string, DayCounts>() : dayCounts(loaded.body)), [loaded])
  const hourSummary = useMemo(
    () => (loaded === null || loaded.body.hours.length === 0 ? null : hourView(loaded.summary.time.byHour)),
    [loaded],
  )
  const compareShown = useReveal(!loading && loaded !== null && !loaded.empty)

  useEffect(() => {
    onSummary?.(loaded?.summary ?? null, { loading, error, empty: loaded?.empty ?? false })
    // onSummary is read through the latest render; it is reported per load state change only.
  }, [loaded, loading, error])

  if (client === null) return <div data-testid="overview" class="grid min-w-0 content-start gap-4" />

  const s = loaded?.summary
  const t = s?.totals
  const dim = loaded !== null && (loading || error !== null || !online)
  const showBody = loaded !== null || loading
  const value = (v: string) => (loading && loaded === null ? '…' : v)
  const tiles: { id: string; label: string; value: string; sub?: string }[] = [
    { id: 'pv', label: 'Lượt xem trang', value: value(t ? fmt(t.pv) : '0') },
    { id: 'open', label: 'Mở truyện', value: value(t ? fmt(t.open) : '0') },
    { id: 'dl', label: 'Tải', value: value(t ? fmt(t.dlStart) : '0') },
    {
      id: 'dl-ok',
      label: 'Tải OK',
      value: value(t ? fmt(t.dlOk) : '0'),
      sub: value(t ? pctOf(t.dlOk, t.dlStart) : '—'),
    },
    { id: 'dl-fail', label: 'Tải lỗi', value: value(t ? fmt(t.dlFail) : '0') },
    { id: 'open-fail', label: 'Xem lỗi', value: value(t ? fmt(t.openFail) : '0') },
  ]

  return (
    <div data-testid="overview" class="grid min-w-0 content-start gap-4" aria-busy={loading}>
      {!online ? (
        <div role="alert" class={BANNER}>
          <p>{OFFLINE}</p>
          <button type="button" onClick={retry} class={`${CHIP} ${CHIP_OFF}`}>
            Thử lại
          </button>
        </div>
      ) : (
        error !== null && (
          <div role="alert" class={BANNER}>
            <p>{error}</p>
            <button type="button" onClick={retry} class={`${CHIP} ${CHIP_OFF}`}>
              Thử lại
            </button>
          </div>
        )
      )}

      {showBody && (
        <div
          data-testid="overview-body"
          class={`grid min-w-0 content-start gap-4 ${dim ? 'opacity-60' : 'opacity-100'} ${loaded !== null ? M1A_RELOAD : ''}`}
        >
          <dl data-testid="tiles" class="grid grid-cols-2 gap-4 lg:grid-cols-6">
            {tiles.map((tile, i) => (
              <div key={tile.id} data-testid={`tile-${tile.id}`} class={CARD}>
                <dt class="text-fluid-sm text-ink-muted">{tile.label}</dt>
                <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
                  <ChangedValue text={tile.value} index={i} />
                  {tile.sub !== undefined && <ChangedValue text={tile.sub} index={i} class="ml-2 text-fluid-sm text-ink-muted" />}
                </dd>
              </div>
            ))}
          </dl>

          {usersSlot}

          {loaded?.empty && (
            <p class="text-fluid-base text-ink-muted">
              {loaded.body.firstDay === null
                ? 'Chưa có số liệu nào.'
                : `Chưa có số liệu trong khoảng này. Số liệu bắt đầu từ ngày ${dayLabel(loaded.body.firstDay)}.`}
            </p>
          )}

          {loaded === null && <div class="h-48 rounded-lg bg-line/40 lg:h-64" aria-hidden="true" />}

          {loaded !== null && s !== undefined && !loaded.empty && (
            <>
              <p
                data-testid="compare-line"
                data-reveal={compareShown ? 'shown' : 'hidden'}
                class={`text-fluid-sm text-ink-muted ${compareShown ? M2_SHOWN : M2_HIDDEN}`}
              >
                {compareText(s, loaded.body)}
              </p>

              <section class="grid min-w-0 content-start gap-2">
                <h3 class="font-serif text-fluid-lg font-semibold">Traffic theo ngày</h3>
                <div class="flex flex-wrap items-center gap-2">
                  <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Kiểu biểu đồ">
                    {VIEWS.map((v) => (
                      <button
                        key={v.key}
                        type="button"
                        aria-pressed={view === v.key}
                        disabled={!online}
                        onClick={() => setView(v.key)}
                        class={`${CHIP} ${view === v.key ? CHIP_ON : CHIP_OFF}`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                  <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Chỉ số biểu đồ">
                    {MEASURES.map((m) => {
                      const locked = view === 'hour' && m.key !== 'pv'
                      return (
                        <button
                          key={m.key}
                          type="button"
                          aria-pressed={shownMeasure === m.key}
                          disabled={!online || locked}
                          title={locked ? HOUR_ONLY : undefined}
                          aria-describedby={locked ? HOUR_ONLY_ID : undefined}
                          onClick={() => setMeasure(m.key)}
                          class={`${CHIP} ${shownMeasure === m.key ? CHIP_ON : CHIP_OFF}`}
                        >
                          {m.label}
                        </button>
                      )
                    })}
                    <span id={HOUR_ONLY_ID} class="sr-only">
                      {HOUR_ONLY}
                    </span>
                  </div>
                </div>
                {/* M6: both views stay mounted; the outgoing one fades out (--dur-fast) as the incoming one fades in (--dur-base). */}
                <div class="grid min-w-0 grid-cols-1 grid-rows-1">
                  <div
                    data-testid="overview-chart"
                    inert={view === 'hour'}
                    aria-hidden={view === 'hour' ? 'true' : undefined}
                    onClick={() => scrollToHighlight(highlight)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') scrollToHighlight(highlight)
                    }}
                    class={`col-start-1 row-start-1 min-w-0 transition-opacity motion-reduce:transition-none ${
                      view === 'day'
                        ? 'opacity-100 duration-(--dur-base) ease-(--ease-out)'
                        : 'pointer-events-none opacity-0 duration-(--dur-fast) ease-(--ease-in)'
                    }`}
                  >
                    <LineChart
                      series={series}
                      label={MEASURES.find((m) => m.key === measure)!.label}
                      highlightDay={highlight}
                      onHighlight={setHighlight}
                    />
                  </div>
                  <div
                    data-testid="overview-chart-hour"
                    inert={view === 'day'}
                    aria-hidden={view === 'day' ? 'true' : undefined}
                    class={`col-start-1 row-start-1 min-w-0 transition-opacity motion-reduce:transition-none ${
                      view === 'hour'
                        ? 'opacity-100 duration-(--dur-base) ease-(--ease-out)'
                        : 'pointer-events-none opacity-0 duration-(--dur-fast) ease-(--ease-in)'
                    }`}
                  >
                    {hourSummary === null ? (
                      <p class="flex h-48 items-center justify-center text-fluid-sm text-ink-muted lg:h-64">
                        {hourEmptyText(loaded.body.firstDay)}
                      </p>
                    ) : (
                      <>
                        <BarChart
                          values={hourSummary.byHour.map((h) => ({ label: h.hour, value: h.avg }))}
                          title="Lượt xem trung bình theo giờ"
                          highlightIndex={hourIndex}
                          onHighlight={setHourIndex}
                        />
                        {hourSummary.peak !== null && (
                          <p class="mt-2 text-fluid-sm text-ink-muted">
                            {`Trung bình mỗi ngày · cao nhất ${hourSummary.peak.range} (${fmt(hourSummary.peak.value)} lượt)`}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </section>

              <TimePanel
                weekday={s.time.byWeekday}
                hours={loaded.body.hours}
                empty={false}
                loading={loading}
                error={error}
                online={online}
              />

              <section class="grid min-w-0 content-start gap-2">
                <h3 class="font-serif text-fluid-lg font-semibold">Phễu</h3>
                <Funnel funnel={s.funnel} />
              </section>

              <p data-testid="inbox-line" class="text-fluid-sm text-ink-muted">
                {`Yêu cầu truyện ${fmt(s.inbox.requests)} · Báo lỗi ${fmt(s.inbox.reports)}`}
              </p>

              <DevicePanel device={s.device} empty={false} loading={loading} error={error} online={online} />

              <SearchPanel search={s.search} empty={false} loading={loading} error={error} online={online} />

              <div data-testid="failure-grid" class="grid gap-4 lg:grid-cols-2">
                <section class="grid min-w-0 content-start gap-2">
                  <h3 class="font-serif text-fluid-lg font-semibold">Lỗi theo lý do</h3>
                  <div class="overflow-x-auto">
                    <table class="w-full text-fluid-sm">
                      <caption class="sr-only">Lỗi theo lý do</caption>
                      <thead>
                        <tr class="border-b border-line">
                          <th scope="col" class={TH}>Lý do</th>
                          <th scope="col" class={TH_NUM}>Tải lỗi</th>
                          <th scope="col" class={TH_NUM}>Xem lỗi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.failReasons.map((r) => (
                          <tr key={r.group} class="border-b border-line">
                            <td class={TD}>{r.group}</td>
                            <td class={TD_NUM}>{fmt(r.dl)}</td>
                            <td class={TD_NUM}>{fmt(r.open)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section class="grid min-w-0 content-start gap-2">
                  <h3 class="font-serif text-fluid-lg font-semibold">Truyện lỗi nhiều nhất</h3>
                  <div class="overflow-x-auto">
                    <table class="w-full text-fluid-sm">
                      <caption class="sr-only">10 truyện lỗi nhiều nhất</caption>
                      <thead>
                        <tr class="border-b border-line">
                          <th scope="col" class={TH}>#</th>
                          <th scope="col" class={TH}>Truyện</th>
                          <th scope="col" class={TH_NUM}>Tải lỗi</th>
                          <th scope="col" class={TH_NUM}>Xem lỗi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.topFailing.map((r, i) => (
                          <tr key={r.book} class="border-b border-line">
                            <td class={TD}>{i + 1}</td>
                            <td class={TD}>{r.title ?? `khác (${r.book})`}</td>
                            <td class={TD_NUM}>{fmt(r.dlFail)}</td>
                            <td class={TD_NUM}>{fmt(r.openFail)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {s.openFailDetails.length > 0 && (
                <section data-testid="open-fail-details" class="grid min-w-0 content-start gap-2">
                  <h3 class="font-serif text-fluid-lg font-semibold">Chi tiết lỗi mở truyện</h3>
                  <div class="overflow-x-auto lg:max-h-[20rem] lg:overflow-y-auto">
                    <table class="w-full text-fluid-sm">
                      <caption class="sr-only">Chi tiết lỗi mở truyện</caption>
                      <thead>
                        <tr class="border-b border-line">
                          <th scope="col" class={TH}>Truyện</th>
                          <th scope="col" class={TH}>Chi tiết lỗi (giai đoạn : loại : thông điệp)</th>
                          <th scope="col" class={TH_NUM}>Lượt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {s.openFailDetails.map((r) => (
                          <tr key={`${r.book}|${r.detail}`} class="border-b border-line">
                            <td class={TD}>{r.title ?? r.book}</td>
                            <td class={`${TD} font-mono text-xs break-all`}>{r.detail}</td>
                            <td class={TD_NUM}>{fmt(r.n)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              <BooksTable books={s.books} empty={false} loading={loading} error={error} online={online} />
              <div class="flex justify-end">
                <CsvButton
                  testId="csv-books"
                  disabled={loading}
                  onClick={() => downloadCsv(booksCsvName(from, to), booksCsv(s))}
                />
              </div>

              <section class="grid min-w-0 content-start gap-2">
                  <div class="overflow-x-auto lg:max-h-[28rem] lg:overflow-y-auto">
                    <table class="w-full text-fluid-sm">
                      <caption class="sr-only">Số liệu theo ngày</caption>
                      <thead>
                        <tr class="border-b border-line">
                          <th scope="col" class={TH}>Ngày</th>
                          <th scope="col" class={TH_NUM}>Xem</th>
                          <th scope="col" class={TH_NUM}>Mở</th>
                          <th scope="col" class={TH_NUM}>Tải</th>
                          <th scope="col" class={TH_NUM}>OK</th>
                          <th scope="col" class={TH_NUM}>Tải lỗi</th>
                          <th scope="col" class={TH_NUM}>Xem lỗi</th>
                          <th scope="col" class={TH_NUM}>Tìm</th>
                          <th scope="col" class={TH_NUM}>Không thấy</th>
                          <th scope="col" class={TH_NUM}>Yêu cầu</th>
                          <th scope="col" class={TH_NUM}>Báo lỗi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...s.series].reverse().map((d) => {
                          const c = counts.get(d.day) ?? ZERO
                          const hl = highlight === d.day
                          return (
                            <tr
                              key={d.day}
                              id={`day-row-${d.day}`}
                              data-testid={`day-row-${d.day}`}
                              data-highlighted={hl ? 'true' : 'false'}
                              class={`border-b border-line transition-colors duration-(--dur-fast) ease-(--ease-out) ${hl ? 'bg-surface' : ''}`}
                            >
                              <td class={`${TD} border-l-2 ${hl ? 'border-accent' : 'border-transparent'}`}>
                                {dayLabel(d.day)}
                              </td>
                              <td class={TD_NUM}>{fmt(c.pv)}</td>
                              <td class={TD_NUM}>{fmt(c.open)}</td>
                              <td class={TD_NUM}>{fmt(c.dlStart)}</td>
                              <td class={TD_NUM}>{fmt(c.dlOk)}</td>
                              <td class={TD_NUM}>{fmt(c.dlFail)}</td>
                              <td class={TD_NUM}>{fmt(c.openFail)}</td>
                              <td class={TD_NUM}>{fmt(d.searches)}</td>
                              <td class={TD_NUM}>{fmt(d.zero)}</td>
                              <td class={TD_NUM}>{fmt(d.requests)}</td>
                              <td class={TD_NUM}>{fmt(d.reports)}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                <div class="flex justify-end">
                  <CsvButton
                    testId="csv-day"
                    disabled={loading}
                    onClick={() => downloadCsv(dayCsvName(from, to), dayCsv(s))}
                  />
                </div>
                </section>

            </>
          )}
        </div>
      )}
    </div>
  )
}
