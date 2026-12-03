import { signal } from '@preact/signals'
import { useEffect } from 'preact/hooks'
import { APP_VERSION, currentNotes, hasUnseenNotes, markNotesSeen } from '../changelog'
import { IconButton } from './icons/Icon'
import { useBackClose } from './useBackClose'

export const whatsNewOpen = signal(false)

export function openWhatsNew(): void {
  whatsNewOpen.value = true
}

function close(): void {
  whatsNewOpen.value = false
  markNotesSeen()
}

/** The release-notes popup. Opens by itself once per new version, or from the Settings info button. */
export function WhatsNew() {
  useEffect(() => {
    if (hasUnseenNotes()) whatsNewOpen.value = true
  }, [])
  const open = whatsNewOpen.value
  useBackClose(open, close)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!open) return null
  const notes = currentNotes()
  return (
    <div class="fixed inset-0 z-50 grid place-items-center p-gutter" role="presentation">
      <div class="absolute inset-0 bg-black/50" aria-hidden="true" onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        class="relative w-full max-w-md rounded-3xl border border-line bg-surface p-5 text-ink shadow-float"
      >
        <div class="flex items-start justify-between gap-2">
          <div>
            <h2 id="whats-new-title" class="font-serif text-fluid-lg font-semibold">
              Có gì mới
            </h2>
            <p class="text-fluid-sm text-ink-muted">Phiên bản {APP_VERSION}</p>
          </div>
          <IconButton icon="close" label="Đóng" class="-me-2 -mt-2" onClick={close} />
        </div>
        <ul class="mt-3 flex list-disc flex-col gap-1.5 ps-5 text-fluid-sm">
          {notes.items.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}
