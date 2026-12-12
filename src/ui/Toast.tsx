import { useEffect, useState } from 'preact/hooks'
import { toast, type ToastAction } from './toast-store'
import { IconButton } from './icons/Icon'

/**
 * `raised` lifts the toast above the donate banner and tab bar stack when the banner is shown.
 * Tailwind classes are written out in full so the JIT scanner sees them.
 */
export function Toast({ raised = false }: { raised?: boolean }) {
  const current = toast.value
  // The last toast stays mounted while it fades out; `shown` drives the enter and exit.
  const [t, setT] = useState(current)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (current) {
      setT(current)
      const id = setTimeout(() => setShown(true), 0)
      return () => clearTimeout(id)
    }
    setShown(false)
    const id = setTimeout(() => setT(null), 150)
    return () => clearTimeout(id)
  }, [current])
  if (!t) return null
  const run = (a: ToastAction) => {
    a.run()
    toast.value = null
  }
  const motion = shown
    ? 'opacity-100 translate-y-0 duration-(--dur-base) ease-(--ease-out) motion-reduce:duration-(--dur-fast)'
    : 'opacity-0 translate-y-2 duration-(--dur-fast) ease-(--ease-in) motion-reduce:translate-y-0'
  const offset = raised ? 'bottom-36 lg:bottom-20' : 'bottom-20 lg:bottom-6'
  return (
    <div
      role="status"
      aria-live="polite"
      class={`fixed inset-x-gutter ${offset} z-[70] flex items-center justify-between gap-2 rounded-2xl bg-ink py-2 pe-2 ps-4 text-surface shadow-float transition-[opacity,transform] motion-reduce:translate-y-0 lg:left-auto lg:w-96 ${motion}`}
    >
      <span class="min-w-0 flex-1 text-fluid-sm">{t.text}</span>
      {t.action && (
        <button
          type="button"
          class="min-h-11 shrink-0 cursor-pointer rounded-full px-3 text-fluid-sm font-semibold text-accent-on-ink hover:bg-surface/10"
          onClick={() => t.action && run(t.action)}
        >
          {t.action.label}
        </button>
      )}
      <IconButton icon="close" label="Đóng" class="hover:bg-surface/10" onClick={() => (toast.value = null)} />
    </div>
  )
}
