import { useEffect, useRef, useState } from 'preact/hooks'
import type { HqSnapshot } from '../../tts/hq-controller'
import { IconTextButton } from '../icons/Icon'

export interface HqActions {
  accept(): void
  cancel(): void
  later(): void
  retry(): void | Promise<void>
  remove(): void | Promise<void>
}

const MB = 1048576
const PACK_MB = 272
const WEAK = 'Máy này chưa đủ mạnh cho giọng chất lượng cao, tiếp tục dùng giọng hiện tại.'
const CARD = 'card flex min-w-0 flex-col gap-3 p-4 sm:p-5'
const ROW = 'flex flex-wrap gap-2'
const HINT = 'text-fluid-sm text-ink-muted'

function pctOf(done: number, total: number): number {
  return total > 0 ? Math.min(100, Math.max(0, Math.round((done / total) * 100))) : 0
}

function Progress(p: { done: number; total: number }) {
  const pct = pctOf(p.done, p.total)
  // Announce only when the 10% bucket changes, so screen readers are not flooded.
  const bucket = Math.floor(pct / 10) * 10
  const text = `Đang tải… ${pct}% (${Math.round(p.done / MB)} / ${Math.round(p.total / MB)} MB)`
  const [announced, setAnnounced] = useState(`Đang tải… ${bucket}%`)
  useEffect(() => setAnnounced(`Đang tải… ${bucket}%`), [bucket])
  return (
    <>
      <p class="text-fluid-sm tabular-nums">{text}</p>
      <p class="sr-only" aria-live="polite">{announced}</p>
      <div
        role="progressbar"
        aria-label="Tiến độ tải giọng chất lượng cao"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        class="h-2 w-full overflow-hidden rounded-full bg-surface-2"
      >
        <div
          class="h-full w-full origin-left rounded-full bg-accent transition-transform duration-(--dur-base) ease-(--ease-in-out) motion-reduce:transition-none"
          style={{ transform: `scaleX(${pct / 100})` }}
        />
      </div>
    </>
  )
}

function DeleteRow(p: { label: string; onRemove: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (confirming) ok.current?.focus()
  }, [confirming])
  if (!confirming) {
    return <IconTextButton icon="trash" label={p.label} variant="danger" onClick={() => setConfirming(true)} />
  }
  return (
    <div class="flex min-w-0 flex-col gap-2">
      <p class="text-fluid-sm">{`Xoá giọng chất lượng cao (${PACK_MB} MB)? Sẽ dùng giọng dự phòng.`}</p>
      <div class={ROW}>
        <button
          ref={ok}
          type="button"
          onClick={() => {
            setConfirming(false)
            p.onRemove()
          }}
          class="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-danger px-4 text-fluid-sm font-medium text-on-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Xoá
        </button>
        <IconTextButton icon="close" label="Không" onClick={() => setConfirming(false)} />
      </div>
    </div>
  )
}

function pausedText(why: 'offline' | 'cancelled' | 'error' | 'no-space', total: number): string {
  if (why === 'offline') return 'Cần mạng để tải. Giọng hiện tại vẫn dùng được.'
  if (why === 'no-space') return `Không đủ dung lượng trống (cần ~${Math.round(total / MB)} MB).`
  return 'Tải bị gián đoạn.'
}

/** W3: the high-quality voice card. State comes from the controller snapshot; the host passes the actions. */
export function HqVoiceCard(p: { snapshot: HqSnapshot; actions: HqActions }) {
  const s = p.snapshot
  const a = p.actions
  if (s.kind === 'hidden') return null
  return (
    <section role="group" aria-label="Giọng đọc chất lượng cao" class={CARD}>
      <h3 class="text-fluid-base font-semibold">Giọng đọc chất lượng cao</h3>
      {s.kind === 'offer' && (
        <>
          <p class={HINT}>{`Tải một lần ~${PACK_MB} MB, nên dùng Wi-Fi.`}</p>
          {s.metered && <p class={HINT}>Bạn đang dùng dữ liệu di động.</p>}
          <p class={HINT}>Trong lúc tải vẫn nghe giọng hiện tại.</p>
          <div class={ROW}>
            <IconTextButton icon="download" label="Tải ngay" variant="primary" onClick={() => a.accept()} />
            <IconTextButton icon="close" label="Để sau" onClick={() => a.later()} />
          </div>
        </>
      )}
      {s.kind === 'loading' && (
        <>
          <Progress done={s.done} total={s.total} />
          <div class={ROW}>
            <IconTextButton icon="close" label="Huỷ" onClick={() => a.cancel()} />
          </div>
        </>
      )}
      {s.kind === 'paused' && (
        <>
          <p role="status" class="text-fluid-sm">{pausedText(s.why, s.total)}</p>
          <div class={ROW}>
            <IconTextButton icon="refresh" label="Tiếp tục tải" variant="primary" onClick={() => a.accept()} />
          </div>
        </>
      )}
      {s.kind === 'checking' && <p role="status" class="text-fluid-sm">Đang kiểm tra tốc độ máy…</p>}
      {s.kind === 'ready' && (
        <>
          <p role="status" class="text-fluid-sm">Đã sẵn sàng — chuyển giọng từ câu tiếp theo.</p>
          <DeleteRow label="Xoá" onRemove={() => void a.remove()} />
        </>
      )}
      {s.kind === 'weak' && <p class="text-fluid-sm">{WEAK}</p>}
      {s.kind === 'weak-after-probe' && (
        <>
          <p class="text-fluid-sm">{WEAK}</p>
          <div class={ROW}>
            <DeleteRow label={`Xoá để giải phóng ${PACK_MB} MB`} onRemove={() => void a.remove()} />
            <IconTextButton icon="retry" label="Thử lại kiểm tra" onClick={() => void a.retry()} />
          </div>
        </>
      )}
    </section>
  )
}
