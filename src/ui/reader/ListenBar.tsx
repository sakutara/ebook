import { useEffect, useState } from 'preact/hooks'
import { IconButton } from '../icons/Icon'
import type { Listen } from './useListen'

export interface VoiceChip {
  name: string
  /** The genre default narrator (adds "· mặc định"). */
  isDefault: boolean
  onOpen: () => void
}

const RING_HOLD_MS = 1200

/** Voice chip, engine badge and the switch ring (ui.md W1, M2b). */
function Chip(p: { voice: VoiceChip; badge?: 'hq' | 'fallback' | null; switchSeq?: number }) {
  const [ring, setRing] = useState(false)
  useEffect(() => {
    if (!p.switchSeq) return
    setRing(true)
    const id = setTimeout(() => setRing(false), RING_HOLD_MS)
    return () => clearTimeout(id)
  }, [p.switchSeq])
  const { voice: v } = p
  return (
    <div class="flex items-center justify-center gap-2">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Giọng đọc: ${v.name}${v.isDefault ? ', mặc định theo thể loại' : ''}`}
        onClick={v.onOpen}
        class="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-current/10 px-4 text-fluid-sm hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span aria-hidden="true">
          {v.name}
          {v.isDefault ? ' · mặc định' : ''}
        </span>
        <span
          data-ring
          aria-hidden="true"
          class={`pointer-events-none absolute inset-0 rounded-full ring-2 ring-accent motion-reduce:hidden transition-opacity ${
            ring ? 'opacity-100 duration-(--dur-fast) ease-(--ease-out)' : 'opacity-0 duration-(--dur-base) ease-(--ease-in)'
          }`}
        />
      </button>
      {p.badge === 'hq' && (
        <span aria-label="Giọng chất lượng cao" class="text-fluid-sm font-semibold">
          HQ
        </span>
      )}
      {p.badge === 'fallback' && <span class="text-fluid-sm opacity-75">Dự phòng</span>}
    </div>
  )
}

/** Speaker line with M3 enter transition (opacity + 4px slide, opacity-only under reduced motion). */
function SpeakerLine(p: { speaker?: { name: string; voiceLabel: string } | null }) {
  const key = p.speaker ? `${p.speaker.name}\0${p.speaker.voiceLabel}` : ''
  const [shown, setShown] = useState(false)
  useEffect(() => {
    setShown(false)
    if (!key) return
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [key])
  return (
    <p
      aria-live="off"
      class={`text-center text-fluid-sm text-ink-soft empty:hidden transition-[opacity,transform] duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-opacity motion-reduce:translate-y-0 ${
        shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
      }`}
    >
      {p.speaker ? `${p.speaker.name} · ${p.speaker.voiceLabel}` : ''}
    </p>
  )
}

/** Player controls. `compact` is the pill that stays while the reader's other controls are hidden. */
export function ListenBar(p: {
  listen: Listen
  compact?: boolean
  onSettings: () => void
  voice?: VoiceChip
  /** 'hq' while Turbo plays, 'fallback' after a failure, null/absent on a plain TinyVoca session. */
  engineBadge?: 'hq' | 'fallback' | null
  /** Counts engine switches; each change restarts the chip ring. */
  switchSeq?: number
  /** Active character speaker on Turbo, or null when narration / non-Turbo. */
  activeSpeaker?: { name: string; voiceLabel: string } | null
}) {
  const { listen: l } = p
  const { status, message } = l.state
  const going = status === 'playing' || status === 'loading'
  const playButton = (
    <IconButton
      icon={going ? 'pause' : 'play'}
      label={going ? 'Tạm dừng' : 'Đọc tiếp'}
      variant="primary"
      onClick={l.toggle}
      class={status === 'loading' ? 'animate-pulse motion-reduce:animate-none' : ''}
    />
  )
  const away = !l.following && (
    <>
      <IconButton icon="locate" label="Về chỗ đang đọc" onClick={l.locate} />
      <IconButton icon="listen" label="Đọc từ trang này" onClick={l.startHere} />
    </>
  )
  if (p.compact) {
    return (
      <div
        role="group"
        aria-label="Đang nghe"
        class="absolute bottom-[max(0.25rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-current/10 bg-[var(--reader-bg)] px-1 text-[var(--reader-fg)] opacity-90 shadow-float"
      >
        {away}
        {playButton}
      </div>
    )
  }
  return (
    <div role="group" aria-label="Đang nghe" class="flex flex-col gap-1">
      <div class="flex flex-wrap items-center justify-center gap-x-1">
        <IconButton icon="chapter-prev" label="Chương trước" onClick={() => l.skipChapter(-1)} />
        <IconButton icon="sentence-prev" label="Câu trước" onClick={() => l.skip(-1)} />
        {playButton}
        <IconButton icon="sentence-next" label="Câu sau" onClick={() => l.skip(1)} />
        <IconButton icon="chapter-next" label="Chương sau" onClick={() => l.skipChapter(1)} />
        <IconButton icon="sliders" label="Giọng đọc và nhạc" onClick={p.onSettings} />
        <IconButton icon="close" label="Tắt nghe" onClick={l.stop} />
        {away}
      </div>
      {p.voice && <Chip voice={p.voice} badge={p.engineBadge} switchSeq={p.switchSeq} />}
      <SpeakerLine speaker={p.activeSpeaker} />
      <p role="status" aria-live="polite" class="text-center text-fluid-sm opacity-75 empty:hidden">
        {status === 'loading' ? 'Đang chuẩn bị giọng đọc…' : status === 'error' ? `Không đọc được: ${message ?? ''}` : ''}
      </p>
    </div>
  )
}
