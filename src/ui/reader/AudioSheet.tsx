import type { AppDB } from '../../db/db'
import { AudioPanel } from '../audio/AudioPanel'
import { IconButton } from '../icons/Icon'

export function AudioSheet(p: { db: AppDB; onPreview: () => void; onClose: () => void; onOpenBookVoices?: () => void }) {
  return (
    <div
      role="dialog"
      aria-label="Nghe truyện"
      class="fixed inset-x-0 bottom-0 z-30 flex max-h-[80dvh] flex-col rounded-t-3xl border border-line bg-surface text-ink shadow-float lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-96 lg:rounded-3xl"
    >
      <div class="flex items-center justify-between gap-2 p-gutter pb-2">
        <h2 class="text-fluid-lg font-semibold">Nghe truyện</h2>
        <IconButton icon="close" label="Đóng" onClick={p.onClose} />
      </div>
      <div class="overflow-y-auto overscroll-contain p-gutter pt-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {p.onOpenBookVoices && (
          <div class="mb-4">
            <button
              type="button"
              class="btn-outline w-full justify-center text-fluid-sm"
              onClick={() => {
                p.onClose()
                p.onOpenBookVoices?.()
              }}
            >
              Giọng đọc cho truyện này
            </button>
          </div>
        )}
        <AudioPanel db={p.db} onPreview={p.onPreview} />
      </div>
    </div>
  )
}
