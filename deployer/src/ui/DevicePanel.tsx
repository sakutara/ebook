import type { SiteSummary } from '../site-summary'
import { ChangedValue } from './LineChart'

/* M7: new data dims the body (M1a opacity, as TimePanel) and then the new values show; reduced motion = instant. */
const M1A_RELOAD = 'transition-opacity duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none'
const CARD = 'grid min-w-0 content-start gap-2 rounded-xl border border-line bg-surface-2 p-4'
const EMPTY = 'Chưa có số liệu'

export interface DevicePanelProps {
  /** `summary.device` of the shared summary; null until the first load succeeds. */
  device: SiteSummary['device'] | null
  /** No row inside the range: the tiles and versions are replaced by "Chưa có số liệu". */
  empty: boolean
  /** The shared request is in flight. */
  loading: boolean
  /** The shared request failed; the banner is rendered by the shell, this panel only dims. */
  error: string | null
  /** Browser is online; offline dims the panel like an error. */
  online: boolean
}

/** A fraction as a whole-percent string, or "—" when the share is null (zero denominator). */
const pct = (share: number | null): string => (share === null ? '—' : `${Math.round(share * 100)} %`)

/**
 * Thiết bị & mạng panel (W3): installed share, offline share and the top app versions.
 * Props only: it makes no request; the shell feeds `device` from the shared summary.
 */
export function DevicePanel({ device, empty, loading, error, online }: DevicePanelProps) {
  const pending = device === null && loading && !empty
  const dim = device !== null && (loading || error !== null || !online)
  const showBody = device !== null && !empty

  return (
    <section data-testid="device-panel" aria-busy={loading} class="grid min-w-0 content-start gap-4">
      <h3 class="font-serif text-fluid-lg font-semibold">Thiết bị & mạng</h3>

      {pending && <div class="h-32 rounded-lg bg-line/40 lg:h-40" aria-hidden="true" />}

      {empty && <p class="text-fluid-base text-ink-muted">{EMPTY}</p>}

      {showBody && (
        <div
          data-testid="device-body"
          class={`grid min-w-0 content-start gap-4 ${dim ? 'opacity-60' : 'opacity-100'} ${M1A_RELOAD}`}
        >
          <div data-testid="device-split" class="grid min-w-0 grid-cols-2 content-start gap-4 lg:grid-cols-3">
            <dl data-testid="tile-standalone" class={CARD}>
              <dt class="text-fluid-sm text-ink-muted">Cài như ứng dụng</dt>
              <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
                <ChangedValue text={pct(device.standaloneShare)} index={0} />
              </dd>
              <dd class="text-fluid-sm text-ink-muted">% thiết bị hoạt động mỗi ngày</dd>
            </dl>

            <dl data-testid="tile-offline" class={CARD}>
              <dt class="text-fluid-sm text-ink-muted">Xem khi ngoại tuyến</dt>
              <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
                <ChangedValue text={pct(device.offlineShare)} index={1} />
              </dd>
              <dd class="text-fluid-sm text-ink-muted">% lượt xem trang</dd>
            </dl>

            <div data-testid="device-versions" class={`${CARD} col-span-2 lg:col-span-1`}>
              <h4 class="text-fluid-sm text-ink-muted">Phiên bản đang dùng</h4>
              {device.versions.length === 0 ? (
                <p class="text-fluid-base tabular-nums">—</p>
              ) : (
                <ul class="flex flex-wrap gap-x-3 gap-y-1 text-fluid-base tabular-nums">
                  {device.versions.map((v) => (
                    <li key={v.version}>{`${v.version} ${pct(v.share)}`}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
