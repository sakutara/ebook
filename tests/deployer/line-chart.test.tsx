import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/preact'
import { LineChart, type SeriesPoint } from '../../deployer/src/ui/LineChart'

afterEach(() => cleanup())

const SERIES: SeriesPoint[] = [
  { day: '2026-11-01', value: 10 },
  { day: '2026-11-02', value: 20 },
  { day: '2026-11-03', value: 1200 },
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

describe('site-analytics.dashboard.measure', () => {
  it('renders the given series with the measure label as accessible name', () => {
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay={null} onHighlight={() => {}} />,
    )
    expect(group(container).getAttribute('aria-label')).toBe('Biểu đồ Tải theo ngày')
    // one dot per day is drawn only for highlight; the area and line paths exist
    expect(container.querySelectorAll('path').length).toBeGreaterThan(0)
  })

  it('names the measure and the value in the readout when a day is highlighted', () => {
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-03" onHighlight={() => {}} />,
    )
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toBe('Ngày 03/11/2026: 1.200 · Tải')
  })

  it('shows the new values after the series prop changes', () => {
    const { container, rerender } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-03" onHighlight={() => {}} />,
    )
    rerender(
      <LineChart
        series={[{ day: '2026-11-03', value: 7 }]}
        label="Mở"
        highlightDay="2026-11-03"
        onHighlight={() => {}}
      />,
    )
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toBe('Ngày 03/11/2026: 7 · Mở')
    expect(group(container).getAttribute('aria-label')).toBe('Biểu đồ Mở theo ngày')
  })

  it('uses the format prop for values when given', () => {
    const { container } = render(
      <LineChart
        series={SERIES}
        label="Tải"
        highlightDay="2026-11-01"
        onHighlight={() => {}}
        format={(n) => `${n} lần`}
      />,
    )
    const readout = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(readout.textContent).toBe('Ngày 01/11/2026: 10 lần · Tải')
  })
})

describe('site-analytics.dashboard.highlight', () => {
  it('ArrowRight highlights the next day', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-01" onHighlight={onHighlight} />,
    )
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).toHaveBeenCalledWith('2026-11-02')
  })

  it('ArrowLeft highlights the previous day and stops at the first day', () => {
    const onHighlight = vi.fn()
    const { container, rerender } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-02" onHighlight={onHighlight} />,
    )
    fireEvent.keyDown(group(container), { key: 'ArrowLeft' })
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-01')
    rerender(<LineChart series={SERIES} label="Tải" highlightDay="2026-11-01" onHighlight={onHighlight} />)
    fireEvent.keyDown(group(container), { key: 'ArrowLeft' })
    expect(onHighlight).toHaveBeenCalledTimes(1)
  })

  it('ArrowRight at the last day does not move past it', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-03" onHighlight={onHighlight} />,
    )
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).not.toHaveBeenCalled()
  })

  it('Home and End jump to the first and last day', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-02" onHighlight={onHighlight} />,
    )
    fireEvent.keyDown(group(container), { key: 'Home' })
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-01')
    fireEvent.keyDown(group(container), { key: 'End' })
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-03')
  })

  it('with no highlight, ArrowRight starts at the first day', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay={null} onHighlight={onHighlight} />,
    )
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-01')
  })

  it('Escape clears the highlight', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-02" onHighlight={onHighlight} />,
    )
    fireEvent.keyDown(group(container), { key: 'Escape' })
    expect(onHighlight).toHaveBeenLastCalledWith(null)
  })

  it('pointer move highlights the nearest day', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay={null} onHighlight={onHighlight} />,
    )
    const svg = pinSvg(container)
    // plot runs from x=48 to x=592; x=560 is nearest to the last day
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 560 }))
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-03')
    fireEvent(svg, new MouseEvent('pointermove', { bubbles: true, clientX: 60 }))
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-01')
  })

  it('tap (pointer down) highlights the nearest day', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay={null} onHighlight={onHighlight} />,
    )
    const svg = pinSvg(container)
    fireEvent(svg, new MouseEvent('pointerdown', { bubbles: true, clientX: 300 }))
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-02')
  })

  it('site-analytics.dashboard.highlight: a touch tap keeps the highlight after pointerup and pointerleave', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-02" onHighlight={onHighlight} />,
    )
    const svg = pinSvg(container)
    const ev = (type: string) => {
      const e = new MouseEvent(type, { bubbles: false, clientX: 300 })
      Object.defineProperty(e, 'pointerType', { value: 'touch' })
      return e
    }
    fireEvent(svg, ev('pointerup'))
    fireEvent(svg, ev('pointerleave'))
    expect(onHighlight).not.toHaveBeenCalledWith(null)
  })

  it('pointer leave clears the highlight', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-02" onHighlight={onHighlight} />,
    )
    fireEvent(pinSvg(container), new MouseEvent('pointerleave', { bubbles: false }))
    expect(onHighlight).toHaveBeenLastCalledWith(null)
  })

  it('shows the highlight dot and line only while a day is highlighted, at that day x', () => {
    const { container, rerender } = render(
      <LineChart series={SERIES} label="Tải" highlightDay={null} onHighlight={() => {}} />,
    )
    const hl = container.querySelector('[data-highlight]') as SVGGElement
    expect(tokens(hl)).toContain('opacity-0')
    rerender(<LineChart series={SERIES} label="Tải" highlightDay="2026-11-02" onHighlight={() => {}} />)
    const hl2 = container.querySelector('[data-highlight]') as SVGGElement
    expect(tokens(hl2)).toContain('opacity-100')
    const dot = hl2.querySelector('circle') as SVGCircleElement
    const line = hl2.querySelector('line') as SVGLineElement
    // middle of three days sits at the centre of the plot: 48 + 544 / 2
    expect(Number(dot.getAttribute('cx'))).toBe(320)
    expect(Number(line.getAttribute('x1'))).toBe(320)
  })
})

describe('site-analytics.dashboard.highlight (empty and single point)', () => {
  it('empty series shows a text alternative, draws no path and takes no focus', () => {
    const onHighlight = vi.fn()
    const { container } = render(
      <LineChart series={[]} label="Tải" highlightDay={null} onHighlight={onHighlight} />,
    )
    expect(screen.getByText('Chưa có dữ liệu')).toBeTruthy()
    expect(container.querySelectorAll('path').length).toBe(0)
    expect(group(container).getAttribute('tabindex')).toBeNull()
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).not.toHaveBeenCalled()
  })

  it('single point series can be highlighted and arrows stay on it', () => {
    const onHighlight = vi.fn()
    const { container, rerender } = render(
      <LineChart
        series={[{ day: '2026-11-05', value: 4 }]}
        label="Lỗi"
        highlightDay={null}
        onHighlight={onHighlight}
      />,
    )
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    expect(onHighlight).toHaveBeenLastCalledWith('2026-11-05')
    rerender(
      <LineChart
        series={[{ day: '2026-11-05', value: 4 }]}
        label="Lỗi"
        highlightDay="2026-11-05"
        onHighlight={onHighlight}
      />,
    )
    onHighlight.mockClear()
    fireEvent.keyDown(group(container), { key: 'ArrowRight' })
    fireEvent.keyDown(group(container), { key: 'ArrowLeft' })
    expect(onHighlight).not.toHaveBeenCalled()
  })
})

describe('site-analytics.dashboard.measure (cross-fade M1c)', () => {
  it('new path starts transparent and fades in while the old path fades out', async () => {
    const { container, rerender } = render(
      <LineChart series={SERIES} label="Tải" highlightDay={null} onHighlight={() => {}} />,
    )
    rerender(
      <LineChart
        series={[{ day: '2026-11-01', value: 3 }, { day: '2026-11-02', value: 5 }]}
        label="Mở"
        highlightDay={null}
        onHighlight={() => {}}
      />,
    )
    const fading = container.querySelectorAll('[data-series="out"]')
    expect(fading.length).toBe(1)
    expect(tokens(fading[0])).toContain('opacity-100')
    const current = container.querySelector('[data-series="in"]') as Element
    expect(tokens(current)).toContain('opacity-0')
    await waitFor(() => expect(tokens(current)).toContain('opacity-100'))
    expect(tokens(container.querySelector('[data-series="out"]') as Element)).toContain('opacity-0')
  })
})

describe('motion tokens only (M1c, M3)', () => {
  it('every transition uses a duration and easing token with a reduced-motion path', () => {
    const { container, rerender } = render(
      <LineChart series={SERIES} label="Tải" highlightDay="2026-11-01" onHighlight={() => {}} />,
    )
    rerender(
      <LineChart
        series={[{ day: '2026-11-01', value: 3 }]}
        label="Mở"
        highlightDay="2026-11-01"
        onHighlight={() => {}}
      />,
    )
    const all = Array.from(container.querySelectorAll('[class]')).flatMap((el) => tokens(el))
    const animated = all.filter((c) => c.includes('transition') || c.includes('duration') || c.includes('ease'))
    expect(animated.length).toBeGreaterThan(0)
    for (const c of all) {
      expect(c).not.toMatch(/\[/) // no arbitrary durations, easings or transforms
      expect(c).not.toMatch(/translate|scale|rotate|\banimate-/)
    }
    expect(all).toContain('duration-(--dur-instant)')
    expect(all).toContain('duration-(--dur-base)')
    expect(all).toContain('ease-(--ease-out)')
    expect(all).toContain('motion-reduce:transition-none')
  })
})
