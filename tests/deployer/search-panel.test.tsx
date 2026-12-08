import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent } from '@testing-library/preact'
import { SearchPanel, type SearchPanelProps } from '../../deployer/src/ui/SearchPanel'
import type { SiteSummary } from '../../deployer/src/site-summary'

afterEach(() => {
  cleanup()
})

/** Class tokens of the element, e.g. ["grid", "lg:grid-cols-3"]. */
const tokens = (el: Element): string[] => (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)

type Search = SiteSummary['search']

/** Scenario site-analytics.p2.terms: "tiên nghịch" 41 and "abc" 1 in search.zero. */
const SEARCH: Search = {
  searches: 2140,
  zero: 312,
  zeroRate: 0.15,
  terms: [{ term: 'tiên nghịch', n: 41 }],
  allTerms: [
    { term: 'tiên nghịch', n: 41 },
    { term: 'abc', n: 1 },
  ],
}

const PROPS: SearchPanelProps = {
  search: SEARCH,
  empty: false,
  loading: false,
  error: null,
  online: true,
}

function renderPanel(over: Partial<SearchPanelProps> = {}) {
  return render(<SearchPanel {...PROPS} {...over} />)
}

const TOGGLE_LABEL = 'Hiện cả từ chỉ có 1 lượt'
const PRIVACY_NOTE = 'Đã lọc email, đường link và dãy số; từ khoá giữ 1 năm.'

/** Term cells of the terms table, in display order. */
function termCells(): string[] {
  const table = screen.getByRole('table')
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((tr) => tr.querySelectorAll('td')[1]?.textContent ?? '')
}

describe('SearchPanel', () => {
  it('site-analytics.p2.terms: only the terms with count >= 2 are listed until the box is ticked', () => {
    renderPanel({
      search: { ...SEARCH, terms: [{ term: 'tiên nghịch', n: 41 }], allTerms: [...SEARCH.terms, { term: 'abc', n: 1 }] },
    })
    expect(termCells()).toEqual(['tiên nghịch'])
    expect(screen.queryByText('abc')).toBeNull()

    const box = screen.getByRole('checkbox', { name: TOGGLE_LABEL }) as HTMLInputElement
    expect(box.checked).toBe(false)
    fireEvent.click(box)
    expect(box.checked).toBe(true)
    expect(termCells()).toEqual(['tiên nghịch', 'abc'])
  })

  it('site-analytics.p2.terms: the toggle is a native checkbox, unticked by default, with the ui.md label', () => {
    renderPanel()
    const box = screen.getByRole('checkbox', { name: TOGGLE_LABEL }) as HTMLInputElement
    expect(box.type).toBe('checkbox')
    expect(box.checked).toBe(false)
  })

  it('site-analytics.p2.terms: the table caption and the three tiles are shown', () => {
    renderPanel()
    expect(screen.getByText('Từ khoá tìm không có kết quả')).toBeTruthy()
    expect(screen.getByTestId('tile-searches').textContent).toContain('2.140')
    expect(screen.getByTestId('tile-zero').textContent).toContain('312')
    expect(screen.getByTestId('tile-zero-rate').textContent).toContain('15 %')
    expect(screen.getByText('Lượt tìm')).toBeTruthy()
    expect(screen.getByText('Không thấy')).toBeTruthy()
    expect(screen.getByText('Tỉ lệ không thấy')).toBeTruthy()
  })

  it('site-analytics.p2.terms: a null zero rate shows "—"', () => {
    renderPanel({ search: { ...SEARCH, searches: 0, zero: 0, zeroRate: null } })
    expect(screen.getByTestId('tile-zero-rate').querySelector('dd')?.textContent).toBe('—')
  })

  it('site-analytics.p2.terms: the privacy note is the exact ui.md text', () => {
    renderPanel()
    expect(screen.getByText(PRIVACY_NOTE)).toBeTruthy()
  })

  it('site-analytics.p2.terms: the table has the # / Từ khoá / Lượt columns and shows the count', () => {
    renderPanel()
    const headers = within(screen.getByRole('table'))
      .getAllByRole('columnheader')
      .map((th) => th.textContent)
    expect(headers).toEqual(['#', 'Từ khoá', 'Lượt'])
    const firstRow = within(screen.getByRole('table')).getAllByRole('row')[1]
    expect(firstRow.textContent).toContain('41')
  })

  it('site-analytics.p2.terms: no terms at all shows "Chưa có từ khoá nào"', () => {
    renderPanel({ search: { ...SEARCH, terms: [], allTerms: [] } })
    expect(screen.getByText('Chưa có từ khoá nào')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('site-analytics.p2.terms: only single-count terms and the box unticked shows the repeat-hint', () => {
    renderPanel({ search: { ...SEARCH, terms: [], allTerms: [{ term: 'abc', n: 1 }] } })
    expect(screen.getByText('Chưa có từ nào lặp lại từ 2 lần')).toBeTruthy()
    expect(screen.queryByRole('table')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: TOGGLE_LABEL }))
    expect(termCells()).toEqual(['abc'])
  })

  it('site-analytics.p2.terms-text: a term with HTML characters is rendered as plain text, never as markup', () => {
    const evil = '<script>alert(1)</script><b>x</b> & "q"'
    const { container } = renderPanel({
      search: { ...SEARCH, terms: [{ term: evil, n: 5 }], allTerms: [{ term: evil, n: 5 }] },
    })
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
    expect(termCells()).toEqual([evil])
  })

  it('site-analytics.p2.terms-text: the table body is rendered with text nodes only', () => {
    const evil = '<img src=x onerror=alert(1)>'
    const { container } = renderPanel({
      search: { ...SEARCH, terms: [{ term: evil, n: 2 }], allTerms: [{ term: evil, n: 2 }] },
    })
    expect(container.querySelector('img')).toBeNull()
    expect(termCells()).toEqual([evil])
  })

  it('site-analytics.p2.terms: empty range shows "Chưa có số liệu" and no tiles', () => {
    renderPanel({ empty: true, search: { searches: 0, zero: 0, zeroRate: null, terms: [], allTerms: [] } })
    expect(screen.getByText('Chưa có số liệu')).toBeTruthy()
    expect(screen.queryByTestId('tile-searches')).toBeNull()
    expect(screen.queryByTestId('search-body')).toBeNull()
  })

  it('site-analytics.p2.terms: the first load shows the placeholder and no dimmed body', () => {
    const { container } = renderPanel({ search: null, loading: true })
    expect(container.querySelector('[aria-hidden="true"].bg-line\\/40')).not.toBeNull()
    expect(screen.queryByTestId('search-body')).toBeNull()
  })

  it('site-analytics.p2.terms: a reload with data on screen dims the kept body', () => {
    renderPanel({ loading: true })
    expect(tokens(screen.getByTestId('search-body'))).toContain('opacity-60')
    expect(screen.getByTestId('tile-zero-rate').textContent).toContain('15 %')
  })

  it('site-analytics.p2.terms: offline dims the kept data instead of blanking it', () => {
    renderPanel({ online: false })
    expect(tokens(screen.getByTestId('search-body'))).toContain('opacity-60')
    expect(screen.getByTestId('tile-zero-rate').textContent).toContain('15 %')
  })

  it('site-analytics.p2.terms: an error dims the kept data and does not render its own banner', () => {
    renderPanel({ error: 'Không tải được thống kê — kiểm tra mạng hoặc mã quản trị.' })
    expect(tokens(screen.getByTestId('search-body'))).toContain('opacity-60')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('site-analytics.p2.terms: wide layout puts the tiles left and the table right from lg', () => {
    renderPanel()
    expect(tokens(screen.getByTestId('search-split'))).toContain('lg:grid-cols-[1fr_2fr]')
  })

  it('site-analytics.p2.terms.motion: new data dims the body with the fast opacity token and a reduced-motion path', () => {
    renderPanel()
    const body = screen.getByTestId('search-body')
    expect(tokens(body)).toContain('transition-opacity')
    expect(tokens(body)).toContain('duration-(--dur-fast)')
    expect(tokens(body)).toContain('ease-(--ease-out)')
    expect(tokens(body)).toContain('motion-reduce:transition-none')
  })

  it('site-analytics.p2.terms.motion: the toggle changes colour only and never animates layout', () => {
    renderPanel()
    const box = screen.getByRole('checkbox', { name: TOGGLE_LABEL })
    const wrapper = box.parentElement as HTMLElement
    for (const el of [box, wrapper]) {
      const cls = tokens(el)
      expect(cls.some((t) => /^(transition-all|transition-\[|transition-(height|width|size))/.test(t))).toBe(false)
      expect(cls.some((t) => /^(scale|rotate|skew|translate)-/.test(t))).toBe(false)
    }
  })

  it('site-analytics.p2.terms.motion: tiles use the shared value primitive, no scale, rotate, skew or translate-x', () => {
    const { container } = renderPanel()
    for (const el of Array.from(container.querySelectorAll('*'))) {
      const cls = tokens(el)
      expect(cls.some((t) => /^(scale|rotate|skew)-/.test(t) || /^translate-x/.test(t))).toBe(false)
    }
    expect(tokens(screen.getByTestId('tile-zero-rate').querySelector('dd span') as HTMLElement)).toContain('inline-block')
  })
})
