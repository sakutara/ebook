import { IconButton } from '../icons/Icon'
import type { Listen } from './useListen'

/** Player controls. `compact` is the pill that stays while the reader's other controls are hidden. */
export function ListenBar(p: { listen: Listen; compact?: boolean; onSettings: () => void }) {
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
      <p role="status" aria-live="polite" class="text-center text-fluid-sm opacity-75 empty:hidden">
        {status === 'loading' ? 'Đang chuẩn bị giọng đọc…' : status === 'error' ? `Không đọc được: ${message ?? ''}` : ''}
      </p>
    </div>
  )
}
