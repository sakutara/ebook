import type { TocEntry } from '../ui/reader/TocPanel'

// Minimal view of a zip.js entry and of the foliate-js book object (both untyped modules).
interface ZipEntry {
  filename: string
  uncompressedSize: number
  getData(writer: unknown, ...args: unknown[]): Promise<unknown>
}
interface ZipReader {
  getEntries(): Promise<ZipEntry[]>
  close?: () => Promise<unknown>
}
interface FoliateTocItem {
  label?: unknown
  href?: unknown
  subitems?: unknown
}
interface FoliateBook {
  toc?: unknown
}

function toEntries(items: unknown): TocEntry[] {
  if (!Array.isArray(items)) return []
  return (items as FoliateTocItem[]).map((item) => {
    const entry: TocEntry = {
      label: typeof item.label === 'string' ? item.label : '',
      href: typeof item.href === 'string' ? item.href : '',
    }
    if (Array.isArray(item.subitems) && item.subitems.length > 0) entry.subitems = toEntries(item.subitems)
    return entry
  })
}

/**
 * Reads the table of contents of a saved EPUB (`.toc` only; section text is never read).
 * Never rejects: a corrupt blob, an unreadable zip or a missing TOC gives [].
 */
export async function readEpubToc(blob: Blob): Promise<TocEntry[]> {
  let reader: ZipReader | null = null
  try {
    const zip = await import('foliate-js/vendor/zip.js')
    const { EPUB } = await import('foliate-js/epub.js')
    zip.configure({ useWebWorkers: false })

    const zipReader: ZipReader = new zip.ZipReader(new zip.BlobReader(blob))
    reader = zipReader
    const entries: ZipEntry[] = await zipReader.getEntries()
    const map = new Map(entries.map((entry) => [entry.filename, entry]))
    const load =
      (f: (entry: ZipEntry, ...args: unknown[]) => unknown) =>
      (name: string, ...args: unknown[]) => {
        const entry = map.get(name)
        return entry ? f(entry, ...args) : null
      }
    const loadText = load((entry) => entry.getData(new zip.TextWriter()))
    const loadBlob = load((entry, type) => entry.getData(new zip.BlobWriter(type as string)))
    const getSize = (name: string): number => map.get(name)?.uncompressedSize ?? 0

    const book = (await new EPUB({ entries, loadText, loadBlob, getSize }).init()) as FoliateBook
    return toEntries(book.toc)
  } catch {
    return []
  } finally {
    await reader?.close?.().catch(() => undefined)
  }
}
