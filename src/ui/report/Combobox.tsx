import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { matchesQuery, normalize } from '../../domain/title'
import { Icon } from '../icons/Icon'

/** What the box holds: a listed item, free text (allowFree only), or nothing. */
export type Choice<T> = { kind: 'item'; item: T } | { kind: 'text'; text: string } | null

export interface ComboboxProps<T> {
  id: string
  items: readonly T[]
  itemKey: (item: T) => string
  itemLabel: (item: T) => string
  itemSub?: (item: T) => string | undefined
  /** Rendered first, sticky, outside the 100-option window; hidden when the query does not match it. */
  pinned?: T
  value: Choice<T>
  onChange: (next: Choice<T>) => void
  /** Free text allowed (ui.md W3e): kept on blur, selects `pinned` when the text equals its label. */
  allowFree?: boolean
  placeholder?: string
  ariaLabel: string
  disabled?: boolean
  class?: string
}

const WINDOW = 100
const BEFORE_SELECTED = 10
const FREE_MAX = 300

interface Opt<T> {
  id: string
  key: string
  item: T
  pinned: boolean
}

export function Combobox<T>(p: ComboboxProps<T>) {
  const [open, setOpen] = useState(false)
  const [query, setQueryState] = useState<string | null>(null)
  const [active, setActive] = useState(-1)
  const queryRef = useRef<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  function setQuery(v: string | null): void {
    queryRef.current = v
    setQueryState(v)
  }

  const displayText = p.value === null ? '' : p.value.kind === 'item' ? p.itemLabel(p.value.item) : p.value.text
  const text = query ?? displayText
  const q = query ?? ''

  const normLabels = useMemo(() => p.items.map((it) => normalize(p.itemLabel(it))), [p.items])

  const filtered = useMemo(() => {
    const tokens = normalize(q).split(' ').filter(Boolean)
    const idx: number[] = []
    if (tokens.length === 0) {
      for (let i = 0; i < normLabels.length; i++) idx.push(i)
      return idx
    }
    const ranked: Array<[number, number]> = []
    normLabels.forEach((n, i) => {
      if (!matchesQuery(n, q)) return
      const words = n.split(' ')
      const whole = tokens.every((t) => words.includes(t))
      ranked.push([whole ? 0 : 1, i])
    })
    ranked.sort((a, b) => a[0] - b[0] || a[1] - b[1])
    return ranked.map((r) => r[1])
  }, [normLabels, q])

  const selectedKey = p.value?.kind === 'item' ? p.itemKey(p.value.item) : null
  const selectedIdx = selectedKey === null ? -1 : p.items.findIndex((it) => p.itemKey(it) === selectedKey)
  const start = q.trim() === '' && selectedIdx > BEFORE_SELECTED ? selectedIdx - BEFORE_SELECTED : 0
  const windowIdx = filtered.slice(start, start + WINDOW)
  const remaining = filtered.length - windowIdx.length

  const pinnedVisible = p.pinned !== undefined && (q.trim() === '' || matchesQuery(normalize(p.itemLabel(p.pinned)), q))

  const options: Opt<T>[] = []
  if (p.pinned !== undefined && pinnedVisible) {
    options.push({ id: `${p.id}-pin`, key: `pin:${p.itemKey(p.pinned)}`, item: p.pinned, pinned: true })
  }
  for (const i of windowIdx) {
    const it = p.items[i]
    options.push({ id: `${p.id}-o${i}`, key: p.itemKey(it), item: it, pinned: false })
  }

  const listShown = open && !p.disabled && options.length > 0
  const listId = `${p.id}-list`
  const activeId = listShown && active >= 0 && options[active] ? options[active].id : undefined

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' })
  }, [activeId])

  let statusText = ''
  if (open && remaining > 0) statusText = `Còn ${remaining} mục — gõ để tìm`
  else if (open && options.length === 0 && !p.allowFree) statusText = 'Không tìm thấy'

  function openList(): void {
    setOpen(true)
    setActive(-1)
    inputRef.current?.select()
  }

  function pick(o: Opt<T>): void {
    setOpen(false)
    setActive(-1)
    setQuery(null)
    p.onChange({ kind: 'item', item: o.item })
  }

  /** Leave the box: close the list; typed text is committed for allowFree, otherwise the label is restored. */
  function commit(): void {
    const typed = queryRef.current
    setOpen(false)
    setActive(-1)
    setQuery(null)
    if (typed === null || !p.allowFree) return
    const t = typed.trim()
    if (t === '') {
      p.onChange(null)
      return
    }
    if (p.pinned !== undefined && normalize(p.itemLabel(p.pinned)) === normalize(t)) {
      p.onChange({ kind: 'item', item: p.pinned })
      return
    }
    p.onChange({ kind: 'text', text: t })
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (p.disabled) return
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        if (!open) openList()
        else setActive((a) => Math.min(options.length - 1, a + 1))
        break
      case 'ArrowUp':
        e.preventDefault()
        if (!open) openList()
        else setActive((a) => Math.max(-1, a - 1))
        break
      case 'Enter':
        e.preventDefault()
        if (open && active >= 0 && options[active]) pick(options[active])
        else commit()
        break
      case 'Escape':
        if (open) {
          e.preventDefault()
          e.stopPropagation()
          commit()
        }
        break
      case 'Tab':
        commit()
        break
    }
  }

  return (
    <div class={p.class}>
      <input
        ref={inputRef}
        id={p.id}
        type="text"
        role="combobox"
        autocomplete="off"
        aria-autocomplete="list"
        aria-label={p.ariaLabel}
        aria-expanded={listShown}
        aria-controls={listShown ? listId : undefined}
        aria-activedescendant={activeId}
        class="field text-fluid-base"
        placeholder={p.placeholder}
        disabled={p.disabled}
        maxLength={p.allowFree ? FREE_MAX : undefined}
        value={text}
        onInput={(e) => {
          setQuery(e.currentTarget.value)
          setOpen(true)
          setActive(-1)
        }}
        onClick={() => {
          if (!open) openList()
        }}
        onKeyDown={onKeyDown}
        onBlur={commit}
      />
      <div role="status" aria-live="polite" class="text-fluid-sm text-ink-muted">
        {statusText}
      </div>
      {listShown && (
        <ul id={listId} role="listbox" aria-label={p.ariaLabel} class="mt-1 max-h-56 overflow-y-auto rounded-xl border border-line bg-surface">
          {options.map((o, i) => {
            const selected = o.key === selectedKey
            const sub = o.pinned || !p.itemSub ? undefined : p.itemSub(o.item)
            const isActive = i === active
            const bg = o.pinned
              ? isActive
                ? 'sticky top-0 border-b border-line bg-surface-2'
                : 'sticky top-0 border-b border-line bg-surface'
              : isActive
                ? 'bg-surface-2'
                : ''
            return (
              <li
                key={o.id}
                id={o.id}
                role="option"
                aria-selected={selected}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => pick(o)}
                class={`flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-fluid-base ${bg} ${selected ? 'font-semibold text-accent' : 'text-ink'}`}
              >
                <span class="min-w-0">
                  <span class="block">{p.itemLabel(o.item)}</span>
                  {sub && <span class="block text-fluid-sm text-ink-muted">{sub}</span>}
                </span>
                {selected && <Icon name="confirm" class="size-5 shrink-0" />}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
