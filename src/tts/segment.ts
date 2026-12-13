import type { Utterance } from './types'

/**
 * Turns a section document into utterances. Deterministic for equal markup, so the list built
 * from a detached document and the one built from the rendered document line up index by index.
 */

const BLOCKS =
  'address,article,aside,blockquote,body,caption,dd,div,dl,dt,figcaption,figure,footer,h1,h2,h3,h4,h5,h6,header,hr,li,main,ol,p,pre,section,table,td,th,tr,ul'
const BLOCK_SET = new Set(BLOCKS.split(','))
const SKIP = 'script,style,rt,rp,nav,[hidden],[aria-hidden="true"]'
/** Sentences longer than this are cut at a clause mark, so the first sound comes quickly. */
const SOFT_MAX = 200
const HARD_MAX = 260

const SPEAKABLE = /[\p{L}\p{N}]/u
const OPEN_QUOTE = /[“«„「『]/
const CLOSE_FOR: Record<string, string> = { '“': '”', '«': '»', '„': '”', '「': '」', '『': '』', '"': '"' }
const DASH_LINE = /^\s*[-–—]\s*/

interface Block {
  text: string
  map: { node: Text; offset: number }[]
  heading: boolean
  chapterStart: boolean
}

const name = (el: Element): string => el.localName.toLowerCase()

function isNoteRef(el: Element): boolean {
  if (name(el) !== 'a') return false
  const type = el.getAttribute('epub:type') ?? el.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? ''
  return type.includes('noteref') || (!!el.closest('sup') || !!el.querySelector('sup'))
}

function readBlocks(doc: Document, chapterIds: ReadonlySet<string>): Block[] {
  const blocks: Block[] = []
  let cur: Block | null = null
  let pendingChapter = false
  const flush = (): void => {
    if (cur && cur.text.trim() !== '') blocks.push(cur)
    cur = null
  }
  const visit = (node: Node): void => {
    if (node.nodeType === 3) {
      const text = node as Text
      for (let i = 0; i < text.data.length; i++) {
        const ch = text.data[i]
        const space = /\s/.test(ch)
        if (!cur) {
          if (space) continue
          cur = {
            text: '',
            map: [],
            heading: !!text.parentElement?.closest('h1,h2,h3,h4,h5,h6'),
            chapterStart: pendingChapter,
          }
          pendingChapter = false
        }
        if (space && cur.text.endsWith(' ')) continue
        cur.text += space ? ' ' : ch
        cur.map.push({ node: text, offset: i })
      }
      return
    }
    if (node.nodeType !== 1) return
    const el = node as Element
    if (el.matches(SKIP) || isNoteRef(el)) return
    const tag = name(el)
    const block = BLOCK_SET.has(tag)
    if (block || tag === 'br') flush()
    if (el.id && chapterIds.has(el.id)) {
      flush()
      pendingChapter = true
    }
    for (const child of Array.from(el.childNodes)) visit(child)
    if (block) flush()
  }
  if (doc.body) visit(doc.body)
  flush()
  return blocks
}

interface Span {
  from: number
  to: number
  dialogue: boolean
}

/** Splits a block into narration and dialogue. Short quoted terms stay inside the narration. */
export function splitDialogue(text: string): Span[] {
  if (DASH_LINE.test(text)) return [{ from: 0, to: text.length, dialogue: true }]
  const spans: Span[] = []
  let at = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (!OPEN_QUOTE.test(ch) && ch !== '"') continue
    let close = text.indexOf(CLOSE_FOR[ch], i + 1)
    const unclosed = close === -1
    if (unclosed) close = text.length - 1
    const inner = text.slice(i + 1, unclosed ? undefined : close).trim()
    const starts = text.slice(0, i).trim() === ''
    if (inner !== '' && (starts || unclosed || /[.!?…,~]$/.test(inner))) {
      if (text.slice(at, i).trim() !== '') spans.push({ from: at, to: i, dialogue: false })
      spans.push({ from: i, to: close + 1, dialogue: true })
      at = close + 1
    }
    i = close
  }
  if (text.slice(at).trim() !== '') spans.push({ from: at, to: text.length, dialogue: false })
  return spans
}

const ABBREV = /(?:^|[\s(“"])(?:TP|Tp|ThS|TS|GS|PGS|BS|Dr|Mr|Mrs|Ms|St|[A-ZĐ])\.$/

/** Sentence ranges within [from, to). */
function splitSentences(text: string, from: number, to: number): [number, number][] {
  const out: [number, number][] = []
  let start = from
  const re = /[.!?…]+["”»」』’')\]]*(?=\s|$)/g
  const part = text.slice(0, to)
  re.lastIndex = from
  for (let m = re.exec(part); m; m = re.exec(part)) {
    const end = m.index + m[0].length
    if (m[0] === '.' && ABBREV.test(part.slice(start, end))) continue
    out.push([start, end])
    start = end
  }
  if (start < to) out.push([start, to])
  return out
}

function splitLong(text: string, from: number, to: number): [number, number][] {
  const out: [number, number][] = []
  let start = from
  while (to - start > SOFT_MAX) {
    const part = text.slice(start, start + SOFT_MAX)
    let cut = -1
    for (const m of part.matchAll(/[,;:—–](?=\s)/g)) if (m.index >= 40) cut = m.index + 1
    if (cut === -1) {
      if (to - start <= HARD_MAX) break
      cut = part.lastIndexOf(' ')
      if (cut <= 0) cut = SOFT_MAX
    }
    out.push([start, start + cut])
    start += cut
  }
  if (start < to) out.push([start, to])
  return out
}

export function extractUtterances(
  doc: Document,
  opts: { chapterIds?: ReadonlySet<string>; chapterAtTop?: boolean } = {},
): Utterance[] {
  const out: Utterance[] = []
  let chapter = opts.chapterAtTop ?? false
  for (const block of readBlocks(doc, opts.chapterIds ?? new Set())) {
    if (block.chapterStart) chapter = true
    if (!SPEAKABLE.test(block.text)) {
      // "***" and the like: a scene break, heard as a longer silence.
      const prev = out.at(-1)
      if (prev) prev.pause = 'scene'
      continue
    }
    const blockFirst = out.length
    for (const span of splitDialogue(block.text)) {
      for (const [sFrom, sTo] of splitSentences(block.text, span.from, span.to)) {
        const pieces = splitLong(block.text, sFrom, sTo)
        pieces.forEach(([from, to], i) => {
          const raw = block.text.slice(from, to)
          if (!SPEAKABLE.test(raw)) return
          const a = from + (raw.length - raw.trimStart().length)
          const b = from + raw.trimEnd().length
          const last = block.map[b - 1]
          const start = block.map[a]
          const rawSpeaker = start.node.parentElement?.closest('[data-character]')?.getAttribute('data-character')?.trim()
          const speaker = rawSpeaker ? rawSpeaker : undefined
          const spoken = block.text.slice(a, b).replace(DASH_LINE, '')
          const clause = i < pieces.length - 1 || /[,;:—–]["”»」』]?$/.test(spoken)
          out.push({
            text: spoken,
            start,
            end: { node: last.node, offset: last.offset + 1 },
            pause: clause ? 'clause' : 'sentence',
            heading: block.heading,
            dialogue: span.dialogue || speaker !== undefined,
            ...(speaker !== undefined ? { speaker } : {}),
            chapterStart: chapter,
          })
          chapter = false
        })
      }
    }
    if (out.length > blockFirst) out[out.length - 1].pause = 'paragraph'
  }
  return out
}

export function rangeOf(u: Utterance): Range {
  const r = (u.start.node.ownerDocument as Document).createRange()
  r.setStart(u.start.node, u.start.offset)
  r.setEnd(u.end.node, u.end.offset)
  return r
}

/** First utterance that ends after the point where `range` starts (the page being looked at). */
export function indexAtRange(list: Utterance[], range: Range): number {
  for (let i = 0; i < list.length; i++) {
    const e = list[i].end
    if (range.startContainer.ownerDocument !== e.node.ownerDocument && range.startContainer !== e.node.ownerDocument) return 0
    const r = (e.node.ownerDocument as Document).createRange()
    r.setStart(e.node, e.offset)
    r.collapse(true)
    if (r.compareBoundaryPoints(Range.START_TO_START, range) > 0) return i
  }
  return Math.max(0, list.length - 1)
}
