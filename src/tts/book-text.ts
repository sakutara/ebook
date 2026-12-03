import type { ReaderAdapter } from '../reader/adapter'
import { extractUtterances } from './segment'
import type { BookText, Utterance } from './types'

type Toc = ReturnType<ReaderAdapter['toc']>

/** Sections and element ids where the table of contents says a chapter begins. */
export function chapterMarks(toc: Toc): { tops: Set<string>; ids: Map<string, Set<string>>; empty: boolean } {
  const tops = new Set<string>()
  const ids = new Map<string, Set<string>>()
  const walk = (items: { href: string; subitems?: { href: string }[] }[]): void => {
    for (const it of items) {
      const [path, id] = (it.href ?? '').split('#')
      if (path && id) ids.set(path, (ids.get(path) ?? new Set()).add(decodeURIComponent(id)))
      else if (path) tops.add(path)
      if (it.subitems) walk(it.subitems)
    }
  }
  walk(toc)
  return { tops, ids, empty: tops.size === 0 && ids.size === 0 }
}

export interface ReaderBookText extends BookText {
  /** The same list, built from the rendered document of the section. */
  fromRendered(section: number, doc: Document): Utterance[]
}

const KEEP = 3

export function createBookText(adapter: Pick<ReaderAdapter, 'sections' | 'toc' | 'sectionDocument'>): ReaderBookText {
  const sections = adapter.sections()
  const marks = chapterMarks(adapter.toc())
  const cache = new Map<number, Promise<Utterance[]>>()
  const rendered = new WeakMap<Document, Utterance[]>()

  const extract = (section: number, doc: Document): Utterance[] => {
    const href = sections[section]?.href ?? ''
    return extractUtterances(doc, {
      chapterIds: marks.ids.get(href),
      chapterAtTop: marks.empty || marks.tops.has(href),
    })
  }

  return {
    sectionCount: () => sections.length,
    utterances(section) {
      let list = cache.get(section)
      if (!list) {
        list = adapter.sectionDocument(section).then((doc) => (doc ? extract(section, doc) : []))
        cache.set(section, list)
        // Long books: keep only the sections around the one being read.
        for (const key of cache.keys()) {
          if (cache.size <= KEEP) break
          if (key !== section) cache.delete(key)
        }
      }
      return list
    },
    fromRendered(section, doc) {
      let list = rendered.get(doc)
      if (!list) {
        list = extract(section, doc)
        rendered.set(doc, list)
      }
      return list
    },
  }
}
