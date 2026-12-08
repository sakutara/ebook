import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/preact'
import { DevicePanel, type DevicePanelProps } from '../../deployer/src/ui/DevicePanel'
import type { SiteSummary } from '../../deployer/src/site-summary'

afterEach(() => {
  cleanup()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-3"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

type Device = SiteSummary['device']

/** Scenario site-analytics.p2.device: standalone 38 and browser 62 of user.mode; pv 1 000 with pv.offline 60. */
const DEVICE: Device = {
  standaloneShare: 0.38,
  offlineShare: 0.06,
  versions: [
    { version: '1.1.0', share: 0.72 },
    { version: '1.0.1', share: 0.25 },
    { version: 'khác', share: 0.03 },
  ],
}

const PROPS: DevicePanelProps = {
  device: DEVICE,
  empty: false,
  loading: false,
  error: null,
  online: true,
}

function renderPanel(over: Partial<DevicePanelProps> = {}) {
  return render(<DevicePanel {...PROPS} {...over} />)
}

describe('DevicePanel', () => {
  it('site-analytics.p2.device: the install tile reads 38 % and the offline tile reads 6 %', () => {
    renderPanel()
    expect(screen.getByTestId('tile-standalone').textContent).toContain('38 %')
    expect(screen.getByTestId('tile-offline').textContent).toContain('6 %')
    expect(screen.getByText('Cài như ứng dụng')).toBeTruthy()
    expect(screen.getByText('Xem khi ngoại tuyến')).toBeTruthy()
  })

  it('site-analytics.p2.device: the tile notes say what the share is a share of', () => {
    renderPanel()
    expect(screen.getByText('% thiết bị hoạt động mỗi ngày')).toBeTruthy()
    expect(screen.getByText('% lượt xem trang')).toBeTruthy()
  })

  it('site-analytics.p2.device: the versions line lists the top versions and khác in share order', () => {
    renderPanel()
    const list = screen.getByTestId('device-versions')
    expect(list.textContent).toContain('Phiên bản đang dùng')
    expect(list.textContent).toContain('1.1.0 72 %')
    expect(list.textContent).toContain('1.0.1 25 %')
    expect(list.textContent).toContain('khác 3 %')
    const items = within(list).getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['1.1.0 72 %', '1.0.1 25 %', 'khác 3 %'])
  })

  it('site-analytics.p2.device: a null share shows "—" as its value', () => {
    renderPanel({ device: { ...DEVICE, standaloneShare: null, offlineShare: null } })
    const standaloneValue = screen.getByTestId('tile-standalone').querySelector('dd')
    const offlineValue = screen.getByTestId('tile-offline').querySelector('dd')
    expect(standaloneValue?.textContent).toBe('—')
    expect(offlineValue?.textContent).toBe('—')
  })

  it('site-analytics.p2.device: no versions shows "—" in the versions line', () => {
    renderPanel({ device: { ...DEVICE, versions: [] } })
    const list = screen.getByTestId('device-versions')
    expect(list.textContent).toContain('—')
    expect(within(list).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('site-analytics.p2.device: the tiles and the versions share one row from lg', () => {
    renderPanel()
    const split = screen.getByTestId('device-split')
    expect(tokens(split)).toContain('grid')
    expect(tokens(split)).toContain('lg:grid-cols-3')
  })

  it('site-analytics.p2.device: empty range shows "Chưa có số liệu" and no tiles', () => {
    renderPanel({ empty: true, device: { standaloneShare: null, offlineShare: null, versions: [] } })
    expect(screen.getByText('Chưa có số liệu')).toBeTruthy()
    expect(screen.queryByTestId('tile-standalone')).toBeNull()
    expect(screen.queryByTestId('tile-offline')).toBeNull()
    expect(screen.queryByTestId('device-versions')).toBeNull()
  })

  it('site-analytics.p2.device: the first load shows the placeholder and no dimmed body', () => {
    const { container } = renderPanel({ device: null, loading: true })
    expect(container.querySelector('[aria-hidden="true"].bg-line\\/40')).not.toBeNull()
    expect(screen.queryByTestId('device-body')).toBeNull()
  })

  it('site-analytics.p2.device: a reload with data on screen dims the kept body', () => {
    renderPanel({ loading: true })
    expect(tokens(screen.getByTestId('device-body'))).toContain('opacity-60')
    expect(screen.getByTestId('tile-standalone').textContent).toContain('38 %')
  })

  it('site-analytics.p2.device: offline dims the kept data instead of blanking it', () => {
    renderPanel({ online: false })
    expect(tokens(screen.getByTestId('device-body'))).toContain('opacity-60')
    expect(screen.getByTestId('tile-standalone').textContent).toContain('38 %')
  })

  it('site-analytics.p2.device: an error dims the kept data and does not render its own banner', () => {
    renderPanel({ error: 'Không tải được thống kê — kiểm tra mạng hoặc mã quản trị.' })
    expect(tokens(screen.getByTestId('device-body'))).toContain('opacity-60')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('site-analytics.p2.device.motion: new data dims the body with the fast opacity token and a reduced-motion path', () => {
    renderPanel()
    const body = screen.getByTestId('device-body')
    expect(tokens(body)).toContain('transition-opacity')
    expect(tokens(body)).toContain('duration-(--dur-fast)')
    expect(tokens(body)).toContain('ease-(--ease-out)')
    expect(tokens(body)).toContain('motion-reduce:transition-none')
  })

  it('site-analytics.p2.device.motion: tile values use the shared M1b value fade, opacity and translate-y only', () => {
    const { container } = renderPanel()
    const values = container.querySelectorAll('[data-testid^="tile-"] dd')
    expect(values.length).toBeGreaterThan(0)
    for (const el of Array.from(container.querySelectorAll('*'))) {
      const cls = tokens(el)
      expect(cls.some((t) => /^(scale|rotate|skew)-/.test(t) || /^translate-x/.test(t))).toBe(false)
    }
    // The value span is the shared M1b primitive; its timing and reduced-motion path are tested with LineChart.
    expect(tokens(values[0].querySelector('span') as HTMLElement)).toContain('inline-block')
  })
})
