import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/preact'
import { Combobox, type Choice, type ComboboxProps } from '../../src/ui/report/Combobox'

interface Item {
  id: string
  label: string
}

const chapters: Item[] = [
  { id: 'c1', label: 'Chương 1: Mở đầu' },
  { id: 'c2', label: 'Chương 12: Đại chiến' },
  { id: 'c3', label: 'Chương 112: Kết thúc' },
  { id: 'c4', label: 'Phàm Nhân' },
]

const broken: Item = { id: 'broken', label: 'File hỏng' }

function setup(over: Partial<ComboboxProps<Item>> = {}) {
  const onChange = vi.fn<(next: Choice<Item>) => void>()
  const props: ComboboxProps<Item> = {
    id: 'cb',
    items: chapters,
    itemKey: (i) => i.id,
    itemLabel: (i) => i.label,
    value: null,
    onChange,
    ariaLabel: 'Chương',
    ...over,
  }
  render(<Combobox {...props} />)
  const input = screen.getByRole('combobox') as HTMLInputElement
  return { onChange, input }
}

function optionTexts(): string[] {
  return screen.queryAllByRole('option').map((o) => o.textContent ?? '')
}

afterEach(() => {
  cleanup()
})

describe('Combobox', () => {
  it('error-report.select.search: filters the list ignoring accents and case', () => {
    const { input } = setup()
    fireEvent.input(input, { target: { value: 'PHAM nhan' } })
    expect(optionTexts()).toEqual(['Phàm Nhân'])
  })

  it('error-report.select.search: lists whole-word matches before substring matches ("12" gives "Chương 12" before "Chương 112")', () => {
    const { input } = setup()
    fireEvent.input(input, { target: { value: '12' } })
    expect(optionTexts()).toEqual(['Chương 12: Đại chiến', 'Chương 112: Kết thúc'])
  })

  it('error-report.select.listed-only: leaving with unlisted text restores the selected label and never sends the text', () => {
    const { input, onChange } = setup({ value: { kind: 'item', item: chapters[0] } })
    fireEvent.click(input)
    fireEvent.input(input, { target: { value: 'khong co' } })
    fireEvent.blur(input)
    expect(input.value).toBe('Chương 1: Mở đầu')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('error-report.select.listed-only: leaving with no selection restores an empty box', () => {
    const { input, onChange } = setup()
    fireEvent.input(input, { target: { value: 'abc' } })
    fireEvent.blur(input)
    expect(input.value).toBe('')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('error-report.select.keyboard: opens on click, not on focus alone', () => {
    const { input } = setup()
    fireEvent.focus(input)
    expect(input.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('listbox')).toBeTruthy()
  })

  it('error-report.select.keyboard: selects the text on open so typing replaces it', () => {
    const { input } = setup({ value: { kind: 'item', item: chapters[3] } })
    fireEvent.click(input)
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe('Phàm Nhân'.length)
  })

  it('error-report.select.keyboard: down arrow opens, arrows move the active option, Enter picks without submitting', () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault())
    const onChange = vi.fn<(next: Choice<Item>) => void>()
    render(
      <form onSubmit={onSubmit}>
        <Combobox
          id="cb"
          items={chapters}
          itemKey={(i) => i.id}
          itemLabel={(i) => i.label}
          value={null}
          onChange={onChange}
          ariaLabel="Chương"
        />
      </form>,
    )
    const input = screen.getByRole('combobox') as HTMLInputElement
    const activeText = () => document.getElementById(input.getAttribute('aria-activedescendant') ?? '')?.textContent
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(activeText()).toBeUndefined()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeText()).toBe('Chương 1: Mở đầu')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(activeText()).toBe('Chương 12: Đại chiến')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(activeText()).toBe('Chương 1: Mở đầu')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    const notPrevented = fireEvent.keyDown(input, { key: 'Enter' })
    expect(notPrevented).toBe(false)
    expect(onChange).toHaveBeenCalledWith({ kind: 'item', item: chapters[1] })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('error-report.select.keyboard: Tab closes the list', () => {
    const { input } = setup()
    fireEvent.click(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(input, { key: 'Tab' })
    expect(input.getAttribute('aria-expanded')).toBe('false')
  })

  it('error-report.select.large-list: renders at most 100 options and says how many remain', () => {
    const big: Item[] = Array.from({ length: 4221 }, (_, i) => ({ id: `n${i}`, label: `Chương ${i + 1}` }))
    const { input } = setup({ items: big })
    fireEvent.click(input)
    expect(screen.getAllByRole('option')).toHaveLength(100)
    expect(screen.getByRole('status').textContent).toBe('Còn 4121 mục — gõ để tìm')
  })

  it('error-report.chapters.manual: free text is kept on blur, trimmed, and capped at 300 characters', () => {
    const { input, onChange } = setup({ items: [], allowFree: true, pinned: broken, placeholder: 'Nhập chương' })
    expect(input.getAttribute('maxlength')).toBe('300')
    fireEvent.input(input, { target: { value: '  Chương lạ  ' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenCalledWith({ kind: 'text', text: 'Chương lạ' })
  })

  it('error-report.chapters.manual: list shows only "File hỏng", hidden when the text does not match, with no "Không tìm thấy"', () => {
    const { input } = setup({ items: [], allowFree: true, pinned: broken })
    fireEvent.click(input)
    expect(optionTexts()).toEqual(['File hỏng'])
    fireEvent.input(input, { target: { value: 'zzz' } })
    expect(optionTexts()).toEqual([])
    expect(screen.queryByText('Không tìm thấy')).toBeNull()
  })

  it('error-report.chapters.manual: text equal to "File hỏng" ignoring accents and case selects that option', () => {
    const { input, onChange } = setup({ items: [], allowFree: true, pinned: broken })
    fireEvent.input(input, { target: { value: 'FILE HONG' } })
    fireEvent.blur(input)
    expect(onChange).toHaveBeenCalledWith({ kind: 'item', item: broken })
  })

  it('error-report.broken.pinned: "File hỏng" is the first option outside the 100-option window and is sticky', () => {
    const big: Item[] = Array.from({ length: 4221 }, (_, i) => ({ id: `n${i}`, label: `Chương ${i + 1}` }))
    const { input } = setup({ items: big, pinned: broken })
    fireEvent.click(input)
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(101)
    expect(options[0].textContent).toBe('File hỏng')
    expect(options[0].className).toContain('sticky')
    expect(options[0].className).toContain('top-0')
    expect(options[0].className).toContain('border-b')
    expect(options[0].className).toContain('border-line')
    expect(options[0].className).toContain('min-h-11')
  })

  it('error-report.broken.pinned: is hidden when the query does not match it', () => {
    const { input } = setup({ items: chapters, pinned: broken })
    fireEvent.input(input, { target: { value: 'phàm' } })
    expect(optionTexts()).toEqual(['Phàm Nhân'])
    fireEvent.input(input, { target: { value: 'hỏng' } })
    expect(optionTexts()).toEqual(['File hỏng'])
  })

  it('error-report.layers.esc: Esc with the list open closes only the list and stops propagation', () => {
    const outer = vi.fn()
    const { input } = setupWithOuter(outer)
    fireEvent.click(input)
    expect(input.getAttribute('aria-expanded')).toBe('true')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(outer).not.toHaveBeenCalled()
  })

  it('error-report.layers.esc: Esc with the list closed lets the key reach the layer below', () => {
    const outer = vi.fn()
    const { input } = setupWithOuter(outer)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(outer).toHaveBeenCalledTimes(1)
  })
})

function setupWithOuter(outer: (e: Event) => void) {
  const onChange = vi.fn<(next: Choice<Item>) => void>()
  render(
    <div onKeyDown={outer}>
      <Combobox
        id="cb"
        items={chapters}
        itemKey={(i) => i.id}
        itemLabel={(i) => i.label}
        value={null}
        onChange={onChange}
        ariaLabel="Chương"
      />
    </div>,
  )
  const input = screen.getByRole('combobox') as HTMLInputElement
  return { onChange, input }
}
