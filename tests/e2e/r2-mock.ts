import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fakeManifest, FAKE_PACK_BODY_PAD, VIENEU_R2_PREFIX } from '../../src/tts/vieneu-manifest'
import type { BrowserContext, Request, Route } from '@playwright/test'

/** A book as the R2 bucket would describe it (metadata.json + objects). */
export interface MockBook {
  /** Slug; also the folder name and the EPUB object name stem. */
  id: string
  title: string
  author?: string
  genres?: string[]
  /** File name under tests/fixtures. Defaults to book-v1.epub. */
  fixture?: string
  /** Defaults to a stable hash of id and fixture. */
  md5?: string
  /** Defaults to the fixture's byte length. */
  size?: number
  /** ISO upload time; a newer one makes an older cached copy stale. Defaults to 2026-11-01. */
  updatedAt?: string
  /** Cover request answers 404. */
  noCover?: boolean
  /** Holds the EPUB response for this long before answering. */
  delayMs?: number
}

/** Read counts per book id (`counts.json`). Only ids with n > 0 are meaningful. */
export type MockCounts = Record<string, number>

/**
 * `/tally` behaviour. `'off'` (default) answers 404 as before, so specs that do not ask for it see no change.
 * `'ok'` answers 200 `{accepted, rejected}` and records the body; `'unavailable'` answers 503 and records it.
 */
export type MockTally = 'off' | 'ok' | 'unavailable'

/** One POST /tally that reached the mock while `tally` was `'ok'` or `'unavailable'`. */
export interface MockTallyPost {
  contentType: string
  body: string
}

export interface R2MockOptions {
  /** `null` or `undefined` makes `catalog.json` answer 404 (an empty bucket). */
  books?: MockBook[] | null
  /** `counts.json` body; `null` or `undefined` (default) answers 404 so existing specs do not change. */
  counts?: MockCounts | null | 'unavailable'
  /** `/tally` behaviour; `undefined` means `'off'` (404, nothing recorded). */
  tally?: MockTally
}

export interface R2MockController {
  /** Replaces the catalog served from now on (`null` = 404). */
  setBooks(books: MockBook[] | null | undefined): void
  /**
   * Replaces `counts.json` from now on: a map answers `{schema:1,counts}`, `null` answers 404,
   * `'unavailable'` answers 503.
   */
  setCounts(counts: MockCounts | null | 'unavailable'): void
  /** Replaces the `/tally` behaviour from now on (see `MockTally`). */
  setTally(mode: MockTally): void
  /**
   * Replaces `tts/voice-catalog.json` from now on: an object is served as JSON, `null` (default) answers 404.
   */
  setVoiceCatalog(catalog: unknown | null): void
  /** Every URL that reached the R2 mock, in order. */
  readonly requests: string[]
  /** Every POST /tally body recorded while the tally mock was on, in order. */
  readonly tallies: MockTallyPost[]
  /** Number of requests whose path ends with `pathSuffix`. */
  count(pathSuffix: string): number
}

const FIXTURES_DIR = fileURLToPath(new URL('../fixtures/', import.meta.url))
const DEFAULT_FIXTURE = 'book-v1.epub'
const R2_ORIGIN = 'https://r2.test'
const EPUB_MIME = 'application/epub+zip'
const CORS_HEADERS = { 'Access-Control-Allow-Origin': '*' }
const DEFAULT_UPDATED_AT = '2026-11-01T00:00:00.000Z'

/** Same flag the app build reads: the tiny Turbo pack is served and its manifest is the app's. */
const FAKE_VIENEU = process.env.VITE_TTS_FAKE_VIENEU === '1'

/** Body of a dummy pack file whose manifest key is `key`; its size and sha256 are in FAKE_MANIFEST. */
function packBody(key: string): Buffer | null {
  const FAKE_MANIFEST = fakeManifest()
  const name = Object.keys(FAKE_MANIFEST).find((n) => FAKE_MANIFEST[n as keyof typeof FAKE_MANIFEST].key === key)
  return name ? Buffer.from(`fake-vieneu:${name}:${'x'.repeat(FAKE_PACK_BODY_PAD)}`) : null
}

const fixtureCache = new Map<string, Buffer>()
let coverCache: Buffer | undefined

function fixtureBytes(name: string): Buffer {
  let bytes = fixtureCache.get(name)
  if (!bytes) {
    bytes = readFileSync(`${FIXTURES_DIR}${name}`)
    fixtureCache.set(name, bytes)
  }
  return bytes
}

function coverBytes(): Buffer {
  coverCache ??= readFileSync(`${FIXTURES_DIR}cover.jpg`)
  return coverCache
}

/** Path of a book's EPUB object, e.g. `/books/sach-mau/sach-mau.epub`. */
export function epubPath(id: string): string {
  return `/books/${id}/${id}.epub`
}

/** Path of a book's cover object. */
export function coverPath(id: string): string {
  return `/books/${id}/cover.jpg`
}

const AUTHORS = ['Nhĩ Căn', 'Vong Ngữ', 'Thiên Tàm Thổ Đậu'] as const
const GENRES = ['Tiên hiệp', 'Huyền huyễn', 'Khoa huyễn'] as const

/** Builds `n` books titled "Truyện số N" (ids `truyen-so-N`) plus "Đấu Phá Thương Khung" (n + 1 total). */
export function makeLibrary(n: number): MockBook[] {
  const books: MockBook[] = Array.from({ length: n }, (_, i) => {
    const k = i + 1
    return {
      id: `truyen-so-${k}`,
      title: `Truyện số ${k}`,
      author: AUTHORS[i % AUTHORS.length],
      genres: [GENRES[i % GENRES.length]],
    }
  })
  return [
    ...books,
    {
      id: 'dau-pha-thuong-khung',
      title: 'Đấu Phá Thương Khung',
      author: 'Thiên Tàm Thổ Đậu',
      genres: ['Huyền huyễn'],
    },
  ]
}

function resolvedFixture(book: MockBook): string {
  return book.fixture ?? DEFAULT_FIXTURE
}

function resolvedMd5(book: MockBook): string {
  return book.md5 ?? createHash('md5').update(`${book.id}:${resolvedFixture(book)}`).digest('hex')
}

function resolvedSize(book: MockBook): number {
  return book.size ?? fixtureBytes(resolvedFixture(book)).length
}

/** Metadata entry in the shape the app reads from catalog.json. */
function toEntry(book: MockBook) {
  return {
    id: book.id,
    title: book.title,
    author: book.author ?? '',
    genres: book.genres ?? [],
    description: '',
    epub: `${book.id}.epub`,
    size: resolvedSize(book),
    md5: resolvedMd5(book),
    updatedAt: book.updatedAt ?? DEFAULT_UPDATED_AT,
  }
}

async function answerPreflight(route: Route, request: Request): Promise<void> {
  const requested = request.headers()['access-control-request-headers']
  await route.fulfill({
    status: 204,
    headers: {
      ...CORS_HEADERS,
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      ...(requested ? { 'Access-Control-Allow-Headers': requested } : {}),
    },
  })
}

async function notFound(route: Route): Promise<void> {
  await route.fulfill({ status: 404, headers: CORS_HEADERS, body: 'not found' })
}

/**
 * Routes the R2 Worker endpoints used by the app (`catalog.json`, covers, EPUBs) for the given
 * browser context. Call before navigating. Answers with the Worker's cache headers and CORS.
 */
export async function mockR2(context: BrowserContext, options: R2MockOptions = {}): Promise<R2MockController> {
  let books: MockBook[] | null = options.books ?? null
  let counts: MockCounts | null | 'unavailable' = options.counts ?? null
  let tally: MockTally = options.tally ?? 'off'
  let voiceCatalog: unknown | null = null
  const requests: string[] = []
  const tallies: MockTallyPost[] = []

  // The "Có gì mới" popup opens once per version and its modal blocks clicks; keep it out of e2e unless a spec clears the key.
  const appVersion = JSON.parse(readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')).version as string
  await context.addInitScript((v) => {
    try {
      if (localStorage.getItem('whatsNewSeen') === null && !sessionStorage.getItem('whatsNewInit')) {
        localStorage.setItem('whatsNewSeen', v)
      }
      sessionStorage.setItem('whatsNewInit', '1')
    } catch { /* storage unavailable */ }
  }, appVersion)

  // e2e never reaches the real Google Form. Rule: register docs.google.com recorders after mockR2; the default is abort, last route wins.
  await context.route('https://docs.google.com/**', (route) => route.abort())

  await context.route(`${R2_ORIGIN}/**`, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    requests.push(request.url())

    if (request.method() === 'OPTIONS') return answerPreflight(route, request)

    if (url.pathname === '/counts.json') {
      if (counts === 'unavailable') {
        await route.fulfill({ status: 503, headers: CORS_HEADERS, body: 'unavailable' })
        return
      }
      if (counts === null) return notFound(route)
      await route.fulfill({
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ schema: 1, counts }),
      })
      return
    }

    if (url.pathname === '/tally' && tally !== 'off') {
      tallies.push({ contentType: request.headers()['content-type'] ?? '', body: request.postData() ?? '' })
      if (tally === 'unavailable') {
        await route.fulfill({ status: 503, headers: CORS_HEADERS, body: 'unavailable' })
        return
      }
      let accepted = 0
      try {
        accepted = (JSON.parse(request.postData() ?? '') as { counts: unknown[] }).counts.length
      } catch {
        await route.fulfill({ status: 400, headers: CORS_HEADERS, body: 'bad request' })
        return
      }
      await route.fulfill({
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ accepted, rejected: 0 }),
      })
      return
    }

    if (url.pathname === '/tts/voice-catalog.json') {
      if (voiceCatalog === null) return notFound(route)
      await route.fulfill({
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify(voiceCatalog),
      })
      return
    }

    if (FAKE_VIENEU && url.pathname.startsWith(`/${VIENEU_R2_PREFIX}`)) {
      const bytes = packBody(url.pathname.slice(1))
      if (!bytes) return notFound(route)
      const common = {
        ...CORS_HEADERS,
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Type': 'application/octet-stream',
      }
      const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers()['range'] ?? '')
      if (m && (m[1] || m[2])) {
        const total = bytes.length
        const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]))
        const end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1
        if (start >= total || start > end) {
          await route.fulfill({ status: 416, headers: { ...common, 'Content-Range': `bytes */${total}` }, body: '' })
          return
        }
        const part = bytes.subarray(start, end + 1)
        await route.fulfill({
          status: 206,
          headers: { ...common, 'Content-Range': `bytes ${start}-${end}/${total}`, 'Content-Length': String(part.length) },
          body: part,
        })
        return
      }
      await route.fulfill({ status: 200, headers: { ...common, 'Content-Length': String(bytes.length) }, body: bytes })
      return
    }

    if (url.pathname === '/catalog.json') {
      if (books === null) return notFound(route)
      const body = { schema: 1, generatedAt: DEFAULT_UPDATED_AT, books: books.map(toEntry) }
      await route.fulfill({
        status: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' },
        body: JSON.stringify(body),
      })
      return
    }

    const cover = /^\/books\/([^/]+)\/cover\.jpg$/.exec(url.pathname)
    if (cover) {
      const id = decodeURIComponent(cover[1])
      const book = books?.find((b) => b.id === id)
      if (!book || book.noCover) return notFound(route)
      await route.fulfill({
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'image/jpeg',
          // Not HTTP-cached, so an offline reload can only show the cover from the service worker's cache.
          'Cache-Control': 'no-store',
        },
        body: coverBytes(),
      })
      return
    }

    const epub = /^\/books\/([^/]+)\/([^/]+)\.epub$/.exec(url.pathname)
    if (epub) {
      const id = decodeURIComponent(epub[1])
      const book = books?.find((b) => b.id === id)
      if (!book) return notFound(route)
      if (book.delayMs) await new Promise((resolve) => setTimeout(resolve, book.delayMs))
      const bytes = fixtureBytes(resolvedFixture(book))
      await route.fulfill({
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Access-Control-Expose-Headers': 'Content-Length',
          'Accept-Ranges': 'bytes',
          // Not HTTP-cached: every download must reach the mock so the request counts are exact.
          'Cache-Control': 'no-store',
          'Content-Type': EPUB_MIME,
          'Content-Length': String(bytes.length),
        },
        body: bytes,
      })
      return
    }

    await notFound(route)
  })

  return {
    setBooks(next) {
      books = next ?? null
    },
    setCounts(next) {
      counts = next
    },
    setVoiceCatalog(next) {
      voiceCatalog = next ?? null
    },
    setTally(next) {
      tally = next
    },
    requests,
    tallies,
    count(pathSuffix: string) {
      return requests.filter((u) => new URL(u).pathname.endsWith(pathSuffix)).length
    },
  }
}
