import { useMemo, useState } from 'preact/hooks'
import { createAdminClient, type AdminClient } from '../admin-client'
import { defaultStore, type DeployerStore } from './store-ref'
import { ListenSection } from './ListenSection'
import { SiteOverview, useOnline, type OverviewState } from './SiteOverview'
import { UsersPanel } from './UsersPanel'
import type { SiteSummary } from '../site-summary'
import { vnDay } from '../../../src/stats/site-model'

export interface StatsTabProps {
  store?: DeployerStore
  createClient?: (baseUrl: string, token: string) => AdminClient
}

/** Default window on first open. */
const WINDOW_DAYS = 30
const PRESET_DAYS = [7, 30, 90] as const
/** Same limit as the Worker's listen-stats route (`to - from` in days, at most 366). */
const MAX_SPAN_DAYS = 366
const INVALID_RANGE = 'Khoảng ngày không hợp lệ (tối đa 366 ngày)'

type Section = 'overview' | 'listen'
const SECTIONS: Section[] = ['overview', 'listen']
const SECTION_LABEL: Record<Section, string> = { overview: 'Tổng quan', listen: 'Nghe' }

/** Button colour is the only change on press (M5): colour tokens only, `--dur-fast` and `--ease-out`. */
const BUTTON =
  'min-h-11 cursor-pointer rounded-full border px-4 text-fluid-sm font-medium transition-colors duration-(--dur-fast) ease-(--ease-out)'
const BUTTON_ON = 'border-accent bg-accent text-on-accent'
const BUTTON_OFF = 'border-line bg-surface-2 text-ink-muted hover:text-ink'
const INPUT = 'min-h-11 rounded-lg border border-line bg-surface px-3 text-fluid-base text-ink'

interface Range {
  from: string
  to: string
}

/** Summary and load state Tổng quan reports up: one request feeds Tổng quan and Người dùng. */
interface Shared {
  summary: SiteSummary | null
  state: OverviewState
}
const IDLE: OverviewState = { loading: false, error: null, empty: false }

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

/** Days from `from` to `to` (`to - from`), or NaN for an incomplete date. */
function spanDays(r: Range): number {
  if (!r.from || !r.to) return NaN
  const [fy, fm, fd] = r.from.split('-').map(Number)
  const [ty, tm, td] = r.to.split('-').map(Number)
  return (Date.UTC(ty!, tm! - 1, td!) - Date.UTC(fy!, fm! - 1, fd!)) / 86_400_000
}

/** The invalid-range message for a custom range, or null when it can be sent. */
function rangeError(r: Range): string | null {
  const span = spanDays(r)
  if (Number.isNaN(span) || span < 0 || span > MAX_SPAN_DAYS) return INVALID_RANGE
  return null
}

/**
 * Thống kê tab shell (W1): owns the shared range, the section switch and the busy state.
 * Tổng quan is `SiteOverview` with `UsersPanel` under its tiles, fed by the one summary it
 * loads; Nghe is `ListenSection`. Offline disables the range bar and the section switch (W2e).
 */
export function StatsTab({ store = defaultStore, createClient = createAdminClient }: StatsTabProps) {
  const conn = store.conn.value
  const connected = conn.state === 'ok'
  const [section, setSection] = useState<Section>('overview')
  const [preset, setPreset] = useState<number | 'custom' | null>(WINDOW_DAYS)
  /** Draft range shown in the custom inputs. */
  const [draft, setDraft] = useState<Range>(() => presetRange(WINDOW_DAYS))
  /** Range the visible section loads; changed by presets and by `Xem`. */
  const [applied, setApplied] = useState<Range>(() => presetRange(WINDOW_DAYS))
  const [reloadKey, setReloadKey] = useState(0)
  /** Either visible section has a request in flight; disables the range submit and chips. */
  const [busy, setBusy] = useState(false)
  const [shared, setShared] = useState<Shared>({ summary: null, state: IDLE })
  const online = useOnline()

  const client = useMemo(
    () => (connected ? createClient(conn.baseUrl, conn.token) : null),
    [connected, conn.baseUrl, conn.token, createClient],
  )

  function onSummary(summary: SiteSummary | null, state: OverviewState) {
    setShared({ summary, state })
  }

  function apply(r: Range) {
    setApplied(r)
    setDraft(r)
    setReloadKey((k) => k + 1)
  }

  function pressPreset(days: number) {
    setPreset(days)
    apply(presetRange(days))
  }

  function pressCustom() {
    setPreset('custom')
    setDraft(applied)
  }

  function onSubmit(e: Event) {
    e.preventDefault()
    if (!connected || busy || !online || preset !== 'custom') return
    if (rangeError(draft) !== null) return
    apply(draft)
  }

  function onTabKey(e: KeyboardEvent) {
    if (!online || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
    e.preventDefault()
    const step = e.key === 'ArrowRight' ? 1 : SECTIONS.length - 1
    const next = SECTIONS[(SECTIONS.indexOf(section) + step) % SECTIONS.length]!
    setSection(next)
    document.getElementById(`stats-tab-${next}`)?.focus()
  }

  const invalid = preset === 'custom' ? rangeError(draft) : null

  return (
    <div class="grid min-w-0 content-start gap-4">
      <div class="grid gap-3 lg:flex lg:items-center lg:justify-between">
        <h2 class="font-serif text-fluid-lg font-semibold">Thống kê</h2>
        <div role="tablist" aria-label="Phần thống kê" class="flex flex-wrap items-center gap-2" onKeyDown={onTabKey}>
          {SECTIONS.map((s) => {
            const on = section === s
            return (
              <button
                key={s}
                id={`stats-tab-${s}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={`stats-panel-${s}`}
                tabIndex={on ? 0 : -1}
                disabled={!online}
                onClick={() => setSection(s)}
                class={`${BUTTON} ${on ? BUTTON_ON : BUTTON_OFF}`}
              >
                {SECTION_LABEL[s]}
              </button>
            )
          })}
        </div>
      </div>

      <form class="grid gap-3" onSubmit={onSubmit}>
        <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Khoảng ngày">
          {PRESET_DAYS.map((days) => (
            <button
              key={days}
              type="button"
              aria-pressed={preset === days}
              disabled={!connected || busy || !online}
              onClick={() => pressPreset(days)}
              class={`${BUTTON} ${preset === days ? BUTTON_ON : BUTTON_OFF}`}
            >
              {`${days} ngày`}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={preset === 'custom'}
            disabled={!connected || busy || !online}
            onClick={pressCustom}
            class={`${BUTTON} ${preset === 'custom' ? BUTTON_ON : BUTTON_OFF}`}
          >
            Tuỳ chọn
          </button>
        </div>

        {preset === 'custom' && (
          <div class="grid gap-3">
            <div class="grid grid-cols-2 gap-3">
              <label class="grid gap-1 text-fluid-sm text-ink-muted">
                Từ ngày
                <input
                  type="date"
                  class={INPUT}
                  value={draft.from}
                  max={draft.to}
                  disabled={!connected || !online}
                  onInput={(e) => setDraft({ ...draft, from: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
              <label class="grid gap-1 text-fluid-sm text-ink-muted">
                Đến ngày
                <input
                  type="date"
                  class={INPUT}
                  value={draft.to}
                  min={draft.from}
                  disabled={!connected || !online}
                  onInput={(e) => setDraft({ ...draft, to: (e.currentTarget as HTMLInputElement).value })}
                />
              </label>
            </div>
            <div>
              <button
                type="submit"
                disabled={!connected || busy || !online || invalid !== null}
                class={`${BUTTON} ${BUTTON_ON}`}
              >
                Xem
              </button>
            </div>
            {invalid !== null && (
              <p role="alert" class="rounded-lg bg-danger-soft px-3 py-2 text-fluid-sm text-danger">
                {invalid}
              </p>
            )}
          </div>
        )}
      </form>

      <p class="text-fluid-sm text-ink-muted">{`${dayLabel(applied.from)} – ${dayLabel(applied.to)}`}</p>

      {!connected && <p class="text-fluid-sm text-ink-muted">Kết nối Worker để xem thống kê</p>}

      {section === 'overview' && (
        <div id="stats-panel-overview" role="tabpanel" aria-labelledby="stats-tab-overview" class="grid gap-4">
          <div data-testid="overview-slot">
            <SiteOverview
              client={client}
              store={store}
              from={applied.from}
              to={applied.to}
              reloadKey={reloadKey}
              onBusyChange={setBusy}
              onSummary={onSummary}
              usersSlot={
                <div data-testid="users-slot">
                  <UsersPanel
                    users={shared.summary?.users ?? null}
                    cohorts={shared.summary?.cohorts ?? null}
                    to={applied.to}
                    today={vnDay(Date.now())}
                    empty={shared.state.empty}
                    loading={shared.state.loading}
                    error={shared.state.error}
                    online={online}
                  />
                </div>
              }
            />
          </div>
        </div>
      )}

      {section === 'listen' && (
        <div id="stats-panel-listen" role="tabpanel" aria-labelledby="stats-tab-listen">
          <ListenSection
            client={client}
            store={store}
            from={applied.from}
            to={applied.to}
            reloadKey={reloadKey}
            onBusyChange={setBusy}
          />
        </div>
      )}
    </div>
  )
}
