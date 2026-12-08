import { useRef } from 'preact/hooks'

export interface BarValue {
  /** Bar label under the bar, e.g. "14" or "T2". */
  label: string
  value: number
}

export interface BarChartProps {
  values: BarValue[]
  /** Caption and accessible name, e.g. "Lượt xem trung bình theo giờ". */
  title: string
  /** Index of the highlighted bar (hover, focus or ←→), or null for none. Controlled. */
  highlightIndex: number | null
  onHighlight: (index: number | null) => void
  format?: (n: number) => string
}

// viewBox geometry (600 x 200); the svg scales with width, keeping the aspect ratio.
const W = 600
const H = 200
const PL = 8
const PR = 8
const PT = 8
const PB = 22
const IW = W - PL - PR
const IH = H - PT - PB
const BASE = PT + IH
const BAR_RATIO = 0.7

const GROUP = 'relative'
const TEXT = 'fill-ink-muted text-xs tabular-nums'
/* Motion (ui.md M8): tokens only, colour only; reduced motion = instant swap. */
const BAR = 'transition-colors duration-(--dur-instant) ease-(--ease-out) motion-reduce:transition-none'
const BAR_IDLE = 'fill-accent/35'
const BAR_ON = 'fill-accent'

const defaultFormat = (n: number) => n.toLocaleString('vi-VN')

interface Geo {
  x: number
  y: number
  w: number
  h: number
  labelX: number
}

function build(values: BarValue[]): Geo[] {
  const n = values.length
  const max = Math.max(1, ...values.map((p) => p.value))
  const slot = IW / n
  const w = slot * BAR_RATIO
  return values.map((p, i) => {
    const h = (Math.max(0, p.value) / max) * IH
    const cx = PL + i * slot + slot / 2
    return { x: cx - w / 2, y: BASE - h, w, h, labelX: cx }
  })
}

export function BarChart({ values, title, highlightIndex, onHighlight, format = defaultFormat }: BarChartProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const n = values.length
  const idx = highlightIndex !== null && highlightIndex >= 0 && highlightIndex < n ? highlightIndex : -1
  const geo = build(values)

  const select = (i: number) => {
    if (i !== highlightIndex) onHighlight(i)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (n === 0) return
    let next: number
    switch (e.key) {
      case 'ArrowRight':
        next = idx < 0 ? 0 : Math.min(n - 1, idx + 1)
        break
      case 'ArrowLeft':
        next = idx < 0 ? n - 1 : Math.max(0, idx - 1)
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = n - 1
        break
      case 'Escape':
        e.preventDefault()
        if (highlightIndex !== null) onHighlight(null)
        return
      default:
        return
    }
    e.preventDefault()
    select(next)
  }

  const indexAt = (clientX: number): number | null => {
    const svg = svgRef.current
    if (!svg || n === 0) return null
    const rect = svg.getBoundingClientRect()
    if (rect.width === 0) return null
    const xView = ((clientX - rect.left) / rect.width) * W
    const i = Math.floor(((xView - PL) / IW) * n)
    return Math.min(n - 1, Math.max(0, i))
  }

  const onPointer = (e: PointerEvent) => {
    const i = indexAt(e.clientX)
    if (i !== null) select(i)
  }

  if (n === 0) {
    return (
      <div class={GROUP} role="group" aria-label={title}>
        <p class="flex h-48 items-center justify-center text-fluid-sm text-ink-muted lg:h-64">Chưa có dữ liệu</p>
      </div>
    )
  }

  const readout =
    idx >= 0
      ? `${values[idx].label}: ${format(values[idx].value)} · ${title}`
      : 'Di chuyển con trỏ hoặc dùng ←→ để xem từng giờ'

  return (
    <div class={GROUP} role="group" aria-label={title} tabIndex={0} onKeyDown={onKeyDown}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden="true"
        class="h-48 w-full touch-none select-none lg:h-64"
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerLeave={(e) => {
          // A touch tap ends with pointerleave; keep the tapped bar highlighted.
          if (e.pointerType === 'touch' || e.pointerType === 'pen') return
          if (highlightIndex !== null) onHighlight(null)
        }}
      >
        {geo.map((g, i) => (
          <rect
            key={i}
            data-bar={i}
            x={g.x}
            y={g.y}
            width={g.w}
            height={g.h}
            class={`${BAR} ${i === idx ? BAR_ON : BAR_IDLE}`}
          />
        ))}
        {values.map((p, i) => (
          <text key={i} x={geo[i].labelX} y={H - 6} text-anchor="middle" class={TEXT}>
            {p.label}
          </text>
        ))}
      </svg>
      <p aria-live="polite" class="mt-2 min-h-6 text-fluid-sm text-ink-muted">
        {readout}
      </p>
      <ol class="sr-only">
        {values.map((p, i) => (
          <li key={i}>{`${p.label}: ${format(p.value)}`}</li>
        ))}
      </ol>
    </div>
  )
}
