import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readEpubToc } from '../../src/reader/epub-toc'

const fixture = (name: string) => resolve(dirname(fileURLToPath(import.meta.url)), '../../tests/fixtures', name)
const fixtureBlob = (name: string) => new Blob([readFileSync(fixture(name))])

// Minimal STORE-only zip with the given entries, used for the "no TOC" case.
function storedZip(files: Array<[string, string]>): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const [name, text] of files) {
    const nameBytes = enc.encode(name)
    const data = enc.encode(text)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(26, nameBytes.length, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    parts.push(new Uint8Array(local.buffer), nameBytes, data)
    const cd = new DataView(new ArrayBuffer(46))
    cd.setUint32(0, 0x02014b50, true)
    cd.setUint16(6, 20, true)
    cd.setUint32(20, data.length, true)
    cd.setUint32(24, data.length, true)
    cd.setUint16(28, nameBytes.length, true)
    cd.setUint32(42, offset, true)
    central.push(new Uint8Array(cd.buffer), nameBytes)
    offset += 30 + nameBytes.length + data.length
  }
  const cdSize = central.reduce((n, p) => n + p.length, 0)
  parts.push(...central)
  const eocd = new DataView(new ArrayBuffer(22))
  eocd.setUint32(0, 0x06054b50, true)
  eocd.setUint16(8, files.length, true)
  eocd.setUint16(10, files.length, true)
  eocd.setUint32(12, cdSize, true)
  eocd.setUint32(16, offset, true)
  parts.push(new Uint8Array(eocd.buffer))
  return new Blob(parts as BlobPart[])
}

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`

const OPF = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>No TOC</dc:title><dc:identifier id="id">x</dc:identifier><dc:language>vi</dc:language></metadata>
  <manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest>
  <spine><itemref idref="c1"/></spine>
</package>`

describe('readEpubToc', () => {
  it('error-report.chapters.saved: returns one entry per chapter of a saved EPUB', async () => {
    const toc = await readEpubToc(fixtureBlob('book-v1.epub'))

    expect(toc).toHaveLength(10)
    for (const entry of toc) {
      expect(entry.label.trim().length).toBeGreaterThan(0)
      expect(typeof entry.href).toBe('string')
    }
  })

  it('error-report.chapters.corrupt: a corrupt zip resolves to an empty list', async () => {
    const bytes = readFileSync(fixture('book-v1.epub'))
    bytes.fill(0, bytes.length - 64) // destroys the end-of-central-directory record
    await expect(readEpubToc(new Blob([bytes]))).resolves.toEqual([])
  })

  it('error-report.chapters.corrupt: a non-zip blob resolves to an empty list', async () => {
    await expect(readEpubToc(new Blob(['this is not a zip file']))).resolves.toEqual([])
  })

  it('error-report.chapters.corrupt: a zip with no table of contents resolves to an empty list', async () => {
    const blob = storedZip([
      ['META-INF/container.xml', CONTAINER],
      ['OEBPS/content.opf', OPF],
      ['OEBPS/c1.xhtml', '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>x</p></body></html>'],
    ])
    await expect(readEpubToc(blob)).resolves.toEqual([])
  })

  it('error-report.chapters.no-download: an empty blob resolves to an empty list', async () => {
    await expect(readEpubToc(new Blob([]))).resolves.toEqual([])
  })
})
