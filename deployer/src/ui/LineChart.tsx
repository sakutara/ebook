import { useEffect, useMemo, useRef, useState } from 'preact/hooks'

export interface SeriesPoint {
  day: string
  value: number
}

export interface LineChartProps {
  series: SeriesPoint[]
  /** Measure name, e.g. "Tải"; used in the accessible name and readout. */
  label: string
  highlightDay: string | null
  onHighlight: (day: string | null) => void
  format?: (n: number) => string
}

// viewBox geometry (600 x 200); the svg scales with width, keeping the aspect ratio.
const W = 600
const H = 200
const PL = 48
const PR = 8
const PT = 8
const PB = 24
const IW = W - PL - PR
const IH = H - PT - PB
const BASE = PT + IH

const GROUP = 'relative'
const TEXT = 'fill-ink-muted text-xs tabular-nums'
/* Motion (ui.md M1c, M3): tokens only, opacity only; reduced motion = instant swap. */
const FADE_IN = 'transition-opacity duration-(--dur-base) ease-(--ease-out) motion-reduce:transition-none'
const FADE_OUT = 'transition-opacity duration-(--dur-fast) ease-(--ease-in) motion-reduce:transition-none'
const HIGHLIGHT = 'transition-opacity duration-(--dur-instant) ease-(--ease-out) motion-reduce:transition-none'

interface Pt {
  x: number
  y: number
  day: string
  value: number
}

interface Geo {
  pts: Pt[]
  line: string
  area: string
  ticks: { y: number; text: string }[]
  dates: { x: number; text: string; anchor: 'start' | 'middle' | 'end' }[]
}

const isoDay = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return { short: `${d}/${m}`, long: `${d}/${m}/${y}` }
}

function build(series: SeriesPoint[], format: (n: number) => string): Geo {
  const n = series.length
  const max = Math.max(1, ...series.map((p) => p.value))
  const xAt = (i: number) => (n === 1 ? PL + IW / 2 : PL + (i * IW) / (n - 1))
  const yAt = (v: number) => BASE - (v / max) * IH
  const pts = series.map((p, i) => ({ x: xAt(i), y: yAt(p.value), day: p.day, value: p.value }))
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ')
  const area = n === 0 ? '' : `${line} L${pts[n - 1].x} ${BASE} L${pts[0].x} ${BASE} Z`
  const ticks = [max, max / 2, 0].map((v) => ({ y: yAt(v), text: format(Math.round(v)) }))
  const dateIdx = n === 0 ? [] : n === 1 ? [0] : [...new Set([0, Math.floor((n - 1) / 2), n - 1])]
  const dates = dateIdx.map((i) => {
    const anchor: 'start' | 'middle' | 'end' = i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'
    return { x: pts[i].x, text: isoDay(pts[i].day).short, anchor }
  })
  return { pts, line, area, ticks, dates }
}

function Paths({
  geo,
  visible,
  fade,
  dataAttr,
  onFaded,
}: {
  geo: Geo
  visible: boolean
  fade: string
  dataAttr: 'out' | 'in'
  onFaded?: () => void
}) {
  return (
    <g class={`${fade} ${visible ? 'opacity-100' : 'opacity-0'}`} data-series={dataAttr} onTransitionEnd={onFaded}>
      <path d={geo.area} class="fill-accent/15" />
      <path d={geo.line} class="fill-none stroke-accent stroke-2" />
      {geo.pts.length === 1 && <circle cx={geo.pts[0].x} cy={geo.pts[0].y} r={3} class="fill-accent" />}
    </g>
  )
}

const defaultFormat = (n: number) => n.toLocaleString('vi-VN')

export function LineChart({ series, label, highlightDay, onHighlight, format = defaultFormat }: LineChartProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  // Callers should pass a stable format (module-level or useCallback); a new function re-runs the cross-fade.
  const geo = useMemo(() => build(series, format), [series, format])
  const n = series.length
  const idx = highlightDay === null ? -1 : series.findIndex((p) => p.day === highlightDay)

  // M1c: the committed geometry fades out while the new one fades in.
  const committed = useRef<Geo>(geo)
  const [outGeo, setOutGeo] = useState<Geo | null>(null)
  const [entered, setEntered] = useState(true)
  useEffect(() => {
    if (committed.current === geo) return
    setOutGeo(committed.current)
    committed.current = geo
    setEntered(false)
    const id = requestAnimationFrame(() => setEntered(true))
    return () => cancelAnimationFrame(id)
  }, [geo])

  const select = (i: number) => {
    const day = series[i].day
    if (day !== highlightDay) onHighlight(day)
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
        if (highlightDay !== null) onHighlight(null)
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
    if (n === 1) return 0
    const i = Math.round(((xView - PL) / IW) * (n - 1))
    return Math.min(n - 1, Math.max(0, i))
  }

  const onPointer = (e: PointerEvent) => {
    const i = indexAt(e.clientX)
    if (i !== null) select(i)
  }

  const readout =
    idx >= 0
      ? `Ngày ${isoDay(series[idx].day).long}: ${format(series[idx].value)} · ${label}`
      : n === 0
        ? ''
        : 'Di chuyển con trỏ hoặc dùng ←→ để xem từng ngày'

  if (n === 0) {
    return (
      <div class={GROUP} role="group" aria-label={`Biểu đồ ${label} theo ngày`}>
        <p class="flex h-48 items-center justify-center text-fluid-sm text-ink-muted lg:h-64">Chưa có dữ liệu</p>
      </div>
    )
  }

  const hl = idx >= 0 ? geo.pts[idx] : null

  return (
    <div class={GROUP} role="group" aria-label={`Biểu đồ ${label} theo ngày`} tabIndex={0} onKeyDown={onKeyDown}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden="true"
        class="h-48 w-full touch-none select-none lg:h-64"
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerLeave={(e) => {
          // A touch tap ends with pointerleave; keep the tapped day highlighted.
          if (e.pointerType === 'touch' || e.pointerType === 'pen') return
          if (highlightDay !== null) onHighlight(null)
        }}
      >
        {geo.ticks.map((t) => (
          <g key={t.text + t.y}>
            <line x1={PL} x2={W - PR} y1={t.y} y2={t.y} class="stroke-line" />
            <text x={PL - 6} y={t.y} dy="0.32em" text-anchor="end" class={TEXT}>
              {t.text}
            </text>
          </g>
        ))}
        {outGeo && <Paths geo={outGeo} visible={!entered} fade={FADE_OUT} dataAttr="out" onFaded={() => setOutGeo(null)} />}
        <Paths geo={geo} visible={entered} fade={FADE_IN} dataAttr="in" />
        {geo.dates.map((d) => (
          <text key={d.x} x={d.x} y={H - 6} text-anchor={d.anchor} class={TEXT}>
            {d.text}
          </text>
        ))}
        <g data-highlight="" class={`${HIGHLIGHT} ${hl ? 'opacity-100' : 'opacity-0'}`}>
          <line x1={hl?.x ?? 0} x2={hl?.x ?? 0} y1={PT} y2={BASE} class="stroke-ink-muted" />
          <circle cx={hl?.x ?? 0} cy={hl?.y ?? 0} r={4} class="fill-accent" />
        </g>
      </svg>
      <p aria-live="polite" class="mt-2 min-h-6 text-fluid-sm text-ink-muted">
        {readout}
      </p>
    </div>
  )
}

/* Shared stats motion primitives (ui.md M1b, M2). Tokens only; opacity and transform only. */

/** M1b stagger: 30 ms per changed value (values fixed by ui.md), at most 6 values (index 0..5). */
export const STAGGER_MS = 30
const STAGGER_MAX = 6

const VALUE_START = 'inline-block opacity-0 translate-y-[0.25em] motion-reduce:translate-none'
const VALUE_ENTER =
  'inline-block opacity-100 translate-y-0 transition-[opacity,translate] duration-(--dur-base) ease-(--ease-out) motion-reduce:duration-(--dur-fast) motion-reduce:delay-0!'
const VALUE_STILL = 'inline-block opacity-100 translate-y-0'

type ValuePhase = 'still' | 'start' | 'enter'

function FadeValue({ text, delay, animate, class: className }: { text: string; delay: string; animate: boolean; class?: string }) {
  const [phase, setPhase] = useState<ValuePhase>(animate ? 'start' : 'still')
  useEffect(() => {
    if (phase !== 'start') return
    // Two frames: the start state is computed before the enter state is set, so the transition runs.
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setPhase('enter'))
    })
    return () => {
      cancelAnimationFrame(outer)
      cancelAnimationFrame(inner)
    }
  }, [phase])
  const cls = phase === 'enter' ? VALUE_ENTER : phase === 'start' ? VALUE_START : VALUE_STILL
  return (
    <span
      data-motion={phase}
      class={className ? `${cls} ${className}` : cls}
      style={{ transitionDelay: delay }}
    >
      {text}
    </span>
  )
}

/**
 * A stat value that fades and rises in when its text changes (M1b). The key remounts the value on
 * every change, so a newer load restarts from the start state; the first render does not animate.
 */
export function ChangedValue({ text, index, class: className }: { text: string; index: number; class?: string }) {
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
  }, [])
  const delay = `${Math.min(index, STAGGER_MAX - 1) * STAGGER_MS}ms`
  return <FadeValue key={text} text={text} delay={delay} animate={mounted.current} class={className} />
}
