import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/preact'
import { BarChart, type BarChartProps, type BarValue } from '../../deployer/src/ui/BarChart'

afterEach(() => cleanup())

const HOURS: BarValue[] = Array.from({ length: 24 }, (_, h) => ({
  label: String(h).padStart(2, '0'),
  value: h === 14 ? 1200 : h,
}))

const WEEK: BarValue[] = [
  { label: 'T2', value: 410 },
  { label: 'T3', value: 380 },
  { label: 'T4', value: 395 },
  { label: 'T5', value: 420 },
  { label: 'T6', value: 470 },
  { label: 'T7', value: 520 },
  { label: 'CN', value: 540 },
]

const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

/** Pin the svg to a 600 px wide box so clientX maps to viewBox units 1:1. */
function pinSvg(container: HTMLElement): SVGSVGElement {
  const svg = container.querySelector('svg') as SVGSVGElement
  svg.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 600, bottom: 200, width: 600, height: 200, x: 0, y: 0, toJSON() {} }) as DOMRect
  return svg
}

function group(container: HTMLElement): HTMLElement {
  return container.querySelector('[role="group"]') as HTMLElement
}

function bars(container: HTMLElement): SVGRectElement[] {
  return Array.from(container.querySelectorAll<SVGRectElement>('rect[data-bar]'))
}

function renderChart(over: Partial<BarChartProps> = {}) {
  const props: BarChartProps = {
    values: HOURS,
    title: 'Lượt xem trung bình theo giờ',
    highlightIndex: null,
    onHighlight: () => {},
    ...over,
  }
  const utils = render(<BarChart {...props} />)
  pinSvg(utils.container)
  return utils
}

describe('site-analytics.p2.by-hour', () => {
  it('renders one bar per hour with the title as accessible name', () => {
    const { container } = renderChart()
    expect(group(container).getAttribute('aria-label')).toBe('Lượt xem trung bình theo giờ')
    expect(bars(container)).toHaveLength(24)
  })

  it('renders seven bars for the weekday variant', () => {
    const { container } = renderChart({ values: WEEK, title: 'Lượt xem trung bình theo thứ' })
    expect(bars(container)).toHaveLength(7)
  })

  it('gives the tallest bar the full inner height and scales the others to it', () => {
    const { container } = renderChart()
    const rects = bars(container)
    const heights = rects.map((r) => Number(r.getAttribute('height')))
    expect(Math.max(...heights)).toBeCloseTo(Number(rects[14].getAttribute('height')), 5)
    expect(heights[0]).toBe(0)
  })

  it('names the peak hour and value in the readout when a bar is highlighted', () => {
    const { container } = renderChart({ highlightIndex: 14 })
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toBe('14: 1.200 · Lượt xem trung bình theo giờ')
  })

  it('shows the hint in the readout when nothing is highlighted', () => {
    const { container } = renderChart()
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toBe('Di chuyển con trỏ hoặc dùng ←→ để xem từng giờ')
  })

  it('highlights only the selected bar with the accent fill', () => {
    const { container } = renderChart({ highlightIndex: 3 })
    const rects = bars(container)
    expect(tokens(rects[3])).toContain('fill-accent')
    expect(tokens(rects[2])).not.toContain('fill-accent')
    expect(tokens(rects[2])).toContain('fill-accent/35')
  })

  it('ArrowRight from no highlight selects the first bar', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ onHighlight })
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).toHaveBeenCalledWith(0)
  })

  it('ArrowLeft from no highlight selects the last bar', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ onHighlight })
    fireEvent.keyDown(group(container), { key: 'ArrowLeft' })
    expect(onHighlight).toHaveBeenCalledWith(23)
  })

  it('ArrowRight moves to the next bar and ArrowLeft to the previous one', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ highlightIndex: 5, onHighlight })
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).toHaveBeenLastCalledWith(6)
    fireEvent.keyDown(group(container), { key: 'ArrowLeft' })
    expect(onHighlight).toHaveBeenLastCalledWith(4)
  })

  it('ArrowRight on the last bar does not move past it', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ highlightIndex: 23, onHighlight })
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).not.toHaveBeenCalled()
  })

  it('Home and End jump to the first and last bar, Escape clears the highlight', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ highlightIndex: 5, onHighlight })
    fireEvent.keyDown(group(container), { key: 'Home' })
    expect(onHighlight).toHaveBeenLastCalledWith(0)
    fireEvent.keyDown(group(container), { key: 'End' })
    expect(onHighlight).toHaveBeenLastCalledWith(23)
    fireEvent.keyDown(group(container), { key: 'Escape' })
    expect(onHighlight).toHaveBeenLastCalledWith(null)
  })

  it('pointer over the chart selects the bar under the pointer', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ onHighlight })
    fireEvent.pointerMove(container.querySelector('svg') as SVGSVGElement, { clientX: 360 })
    expect(onHighlight).toHaveBeenCalledWith(14)
  })

  it('leaving the chart with the mouse clears the highlight', () => {
    const onHighlight = vi.fn()
    const { container } = renderChart({ highlightIndex: 2, onHighlight })
    fireEvent.pointerLeave(container.querySelector('svg') as SVGSVGElement, { pointerType: 'mouse' })
    expect(onHighlight).toHaveBeenCalledWith(null)
  })

  it('provides a text alternative listing every label and value', () => {
    const { container } = renderChart({ values: WEEK, title: 'Lượt xem trung bình theo thứ' })
    const items = Array.from(container.querySelectorAll('.sr-only li')).map((li) => li.textContent)
    expect(items).toEqual(['T2: 410', 'T3: 380', 'T4: 395', 'T5: 420', 'T6: 470', 'T7: 520', 'CN: 540'])
  })

  it('handles all-zero input without NaN geometry', () => {
    const zeros = WEEK.map((p) => ({ ...p, value: 0 }))
    const { container } = renderChart({ values: zeros, highlightIndex: 0 })
    for (const r of bars(container)) {
      expect(Number(r.getAttribute('height'))).toBe(0)
      expect(r.getAttribute('y')).not.toMatch(/NaN/)
    }
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toContain('T2: 0')
  })

  it('renders the empty state without bars when there is no data', () => {
    const { container } = render(<BarChart values={[]} title="Lượt xem trung bình theo giờ" highlightIndex={null} onHighlight={() => {}} />)
    expect(bars(container)).toHaveLength(0)
    expect(container.textContent).toContain('Chưa có dữ liệu')
  })

  it('uses only motion tokens and a motion-reduce outcome on the bars', () => {
    const { container } = renderChart({ highlightIndex: 1 })
    const rect = bars(container)[1]
    const cls = tokens(rect)
    expect(cls).toContain('transition-colors')
    expect(cls).toContain('duration-(--dur-instant)')
    expect(cls).toContain('ease-(--ease-out)')
    expect(cls).toContain('motion-reduce:transition-none')
    for (const c of cls) expect(c).not.toMatch(/duration-\d|ease-\[|delay-/)
  })

  it('uses the format prop for values when given', () => {
    const { container } = renderChart({ highlightIndex: 14, format: (n) => `${n} lần` })
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toBe('14: 1200 lần · Lượt xem trung bình theo giờ')
  })
})
