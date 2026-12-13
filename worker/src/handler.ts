// Pure request logic for the book Worker. No Cloudflare globals: the bindings and the
// edge cache are injected, so the same code runs under Vitest with in-memory fakes.

import { countOnComplete, d1Counter, type D1Like } from './counter'
import { listenStore, parseListens } from './listens'
import { parseTally, resolveSiteRange, siteStore } from './tally'

export interface BucketObject {
  key: string
  size: number
  etag: string
  httpEtag: string
  uploaded: Date
  httpMetadata?: { contentType?: string }
  range?: { offset: number; length: number }
}
export interface BucketObjectBody extends BucketObject {
  body: ReadableStream
  text(): Promise<string>
}
/** Structural subset of R2Bucket. */
export interface Bucket {
  get(
    key: string,
    opts?: { range?: { offset: number; length?: number }; onlyIf?: { etagDoesNotMatch?: string } },
  ): Promise<BucketObjectBody | BucketObject | null>
  head(key: string): Promise<BucketObject | null>
  put(
    key: string,
    body: ReadableStream | ArrayBuffer | string,
    opts?: { httpMetadata?: { contentType?: string }; onlyIf?: { etagMatches?: string } },
  ): Promise<BucketObject | null>
  delete(key: string): Promise<void>
  list(opts: { prefix?: string; cursor?: string; limit?: number }): Promise<{
    objects: BucketObject[]
    truncated: boolean
    cursor?: string
  }>
}
export interface Env {
  BOOKS: Bucket
  ADMIN_TOKEN: string
  ADMIN_ORIGINS: string
  /** Web app origin the `/truyen/<slug>` page sends visitors to (default https://ebook.fiddle.vn). */
  APP_ORIGIN?: string
  /** D1 read counter and listen stats (optional: an unbound deploy keeps serving files). */
  COUNTS?: D1Like & { batch(stmts: unknown[]): Promise<unknown> }
}
export interface EdgeCache {
  match(req: Request): Promise<Response | undefined>
  put(req: Request, res: Response): Promise<void>
}

type ByteRange = { start: number; end: number } | 'unsatisfiable'

const CORS_PUBLIC = {
  'Access-Control-Allow-Origin': '*',
  // The app reads Content-Range (pack downloader) and ETag (catalog) across origins.
  'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag',
}
const PUBLIC_METHODS = 'GET, HEAD, OPTIONS'

export async function handle(
  req: Request,
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  cache: EdgeCache,
): Promise<Response> {
  const url = new URL(req.url)
  if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
    return handleAdmin(req, url, env)
  }
  const key = url.pathname.slice(1)

  const share = SHARE_PATH.exec(url.pathname)
  if (share) return shareGet(req, url, share[1], env)

  if (url.pathname === '/listens') return listensPost(req, env)
  if (url.pathname === '/tally') return tallyPost(req, env)

  if (isPublicKey(key)) {
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { ...CORS_PUBLIC, 'Access-Control-Allow-Methods': PUBLIC_METHODS },
      })
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return textResponse(405, 'Method not allowed', { ...CORS_PUBLIC, Allow: PUBLIC_METHODS })
    }
    if (key === 'counts.json') return countsGet(req, url, env, ctx, cache)
    return publicGet(req, url, key, env, ctx, cache)
  }

  return textResponse(404, 'Not found', CORS_PUBLIC)
}

const LISTENS_MAX_BYTES = 16_384
const LISTENS_METHODS = 'POST, OPTIONS'

/**
 * `POST /listens`: anonymous listen-session batches (decision 0012). The body is awaited into
 * D1 before the answer, so a failed write is reported as 503. Nothing identifying is read or kept.
 */
async function listensPost(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...CORS_PUBLIC,
        'Access-Control-Allow-Methods': LISTENS_METHODS,
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    })
  }
  if (req.method !== 'POST') {
    return textResponse(405, 'Method not allowed', { ...CORS_PUBLIC, Allow: LISTENS_METHODS })
  }
  if (!env.COUNTS) return textResponse(503, 'Listens unavailable', CORS_PUBLIC)
  const declared = Number(req.headers.get('Content-Length') ?? 0)
  if (declared > LISTENS_MAX_BYTES) return textResponse(413, 'Payload too large', CORS_PUBLIC)
  const text = await req.text()
  if (new TextEncoder().encode(text).byteLength > LISTENS_MAX_BYTES) {
    return textResponse(413, 'Payload too large', CORS_PUBLIC)
  }
  const parsed = parseListens(text, Date.now())
  if (parsed === 'bad') return textResponse(400, 'Bad request', CORS_PUBLIC)
  try {
    await listenStore(env.COUNTS).add(parsed.rows, Date.now())
  } catch {
    return textResponse(503, 'Listens unavailable', CORS_PUBLIC)
  }
  return jsonResponse(200, { accepted: parsed.rows.length, rejected: parsed.rejected }, CORS_PUBLIC)
}

const TALLY_METHODS = 'POST, OPTIONS'

/**
 * `POST /tally`: anonymous site-count batches (decision 0013). Same limits and answers as
 * `/listens`; the write is awaited, and nothing identifying (IP, user agent) is read or logged.
 */
async function tallyPost(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...CORS_PUBLIC,
        'Access-Control-Allow-Methods': TALLY_METHODS,
        'Access-Control-Allow-Headers': 'Content-Type',
      },
    })
  }
  if (req.method !== 'POST') {
    return textResponse(405, 'Method not allowed', { ...CORS_PUBLIC, Allow: TALLY_METHODS })
  }
  if (!env.COUNTS) return textResponse(503, 'Tally unavailable', CORS_PUBLIC)
  const declared = Number(req.headers.get('Content-Length') ?? 0)
  if (declared > LISTENS_MAX_BYTES) return textResponse(413, 'Payload too large', CORS_PUBLIC)
  const text = await req.text()
  if (new TextEncoder().encode(text).byteLength > LISTENS_MAX_BYTES) {
    return textResponse(413, 'Payload too large', CORS_PUBLIC)
  }
  const parsed = parseTally(text, Date.now())
  if (parsed === 'bad') return textResponse(400, 'Bad request', CORS_PUBLIC)
  try {
    await siteStore(env.COUNTS).add(parsed.rows, Date.now())
  } catch {
    return textResponse(503, 'Tally unavailable', CORS_PUBLIC)
  }
  return jsonResponse(200, { accepted: parsed.rows.length, rejected: parsed.rejected }, CORS_PUBLIC)
}

const SHARE_PATH = /^\/truyen\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/
const DEFAULT_APP_ORIGIN = 'https://ebook.fiddle.vn'

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/**
 * `GET /truyen/<slug>`: the link people paste into Facebook, Zalo, Telegram… Crawlers do not run
 * JavaScript or read `#fragments`, so this returns a tiny HTML page with Open Graph tags (title,
 * author, description, cover) and sends real visitors on to the app's book popup.
 */
async function shareGet(req: Request, url: URL, slug: string, env: Env): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return textResponse(405, 'Method not allowed', { Allow: 'GET, HEAD' })
  }
  const app = (env.APP_ORIGIN ?? DEFAULT_APP_ORIGIN).replace(/\/+$/, '')
  const target = `${app}/#/book/${encodeURIComponent(slug)}`
  const obj = await env.BOOKS.get(`books/${slug}/metadata.json`)
  if (obj === null || !('text' in obj)) {
    return new Response(null, { status: 302, headers: { Location: app + '/' } })
  }
  let meta: { title?: unknown; author?: unknown; description?: unknown; updatedAt?: unknown }
  try {
    meta = JSON.parse(await obj.text())
  } catch {
    return new Response(null, { status: 302, headers: { Location: target } })
  }
  const str = (v: unknown): string => (typeof v === 'string' ? v : '')
  const title = str(meta.title) || slug
  const author = str(meta.author)
  const desc = (str(meta.description).replace(/\s+/g, ' ').trim() || 'Đọc truyện tại Tủ truyện Fiddle').slice(0, 200)
  const heading = author !== '' ? `${title} — ${author}` : title
  const v = str(meta.updatedAt)
  const image = `${url.origin}/books/${slug}/cover.jpg${v !== '' ? `?v=${encodeURIComponent(v)}` : ''}`
  const shareUrl = `${url.origin}/truyen/${slug}`
  const e = escapeHtml
  const html = `<!DOCTYPE html>
<html lang="vi"><head><meta charset="utf-8">
<title>${e(heading)}</title>
<meta name="description" content="${e(desc)}">
<meta property="og:type" content="book">
<meta property="og:site_name" content="Tủ truyện Fiddle">
<meta property="og:title" content="${e(heading)}">
<meta property="og:description" content="${e(desc)}">
<meta property="og:image" content="${e(image)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:url" content="${e(shareUrl)}">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="${e(heading)}">
<meta name="twitter:description" content="${e(desc)}">
<meta name="twitter:image" content="${e(image)}">
<meta http-equiv="refresh" content="0;url=${e(target)}">
<script>location.replace(${JSON.stringify(target).replace(/</g, '\\u003c')})</script>
</head><body><a href="${e(target)}">${e(heading)}</a></body></html>`
  return new Response(req.method === 'HEAD' ? null : html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  })
}

function isPublicKey(key: string): boolean {
  return key === 'catalog.json' || key === 'counts.json' || key.startsWith('books/') || key.startsWith('tts/')
}

async function publicGet(
  req: Request,
  url: URL,
  key: string,
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  cache: EdgeCache,
): Promise<Response> {
  const cacheable =
    req.method === 'GET' &&
    url.searchParams.has('v') &&
    !req.headers.has('Range') &&
    url.searchParams.get('download') !== '1'

  if (cacheable) {
    const hit = await cache.match(req)
    if (hit) return countDownload(req, url, key, hit, env, ctx)
  }

  const res = await serveObject(req, url, key, env.BOOKS)
  // Cache the uncounted response: the counting wrapper below must not reach the stored copy.
  if (cacheable && res.status === 200) ctx.waitUntil(cache.put(req, res.clone()))
  return countDownload(req, url, key, res, env, ctx)
}

const EPUB_KEY = /^books\/([a-z0-9]+(?:-[a-z0-9]+)*)\/\1\.epub$/

/**
 * Counts a completed reader download: GET, `r=1`, the book's own EPUB, `200`, and `COUNTS`
 * bound. The increment runs only when the body stream is read to the end; a D1 failure is
 * swallowed so the download itself is never affected.
 */
function countDownload(
  req: Request,
  url: URL,
  key: string,
  res: Response,
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
): Response {
  const match = EPUB_KEY.exec(key)
  if (!match || !env.COUNTS || req.method !== 'GET' || url.searchParams.get('r') !== '1') return res
  if (res.status !== 200 || res.body === null) return res
  const slug = match[1]
  const store = d1Counter(env.COUNTS)
  const lenHeader = Number(res.headers.get('Content-Length'))
  const expectedLength = Number.isInteger(lenHeader) && lenHeader > 0 ? lenHeader : undefined
  const body = countOnComplete(
    res.body,
    () => {
      ctx.waitUntil(store.increment(slug, Date.now()).catch(() => {}))
    },
    expectedLength,
  )
  return new Response(body, res)
}

const COUNTS_CACHE_CONTROL = 'public, max-age=300'

/** `GET /counts.json`: every book with n > 0 in one edge-cached document. */
async function countsGet(
  req: Request,
  url: URL,
  env: Env,
  ctx: { waitUntil(p: Promise<unknown>): void },
  cache: EdgeCache,
): Promise<Response> {
  if (!env.COUNTS) return countsUnavailable()
  const cacheKey = new Request(`${url.origin}/counts.json`)
  let res = await cache.match(cacheKey)
  if (!res) {
    try {
      const counts = await d1Counter(env.COUNTS).all()
      res = jsonResponse(200, { schema: 1, counts }, { ...CORS_PUBLIC, 'Cache-Control': COUNTS_CACHE_CONTROL })
    } catch {
      return countsUnavailable()
    }
    ctx.waitUntil(cache.put(cacheKey, res.clone()))
  }
  if (req.method === 'HEAD') return new Response(null, { status: res.status, headers: res.headers })
  return res
}

function countsUnavailable(): Response {
  return textResponse(503, 'Counts unavailable', { ...CORS_PUBLIC, 'Cache-Control': 'no-store' })
}

async function serveObject(req: Request, url: URL, key: string, bucket: Bucket): Promise<Response> {
  const head = await bucket.head(key)
  if (!head) return textResponse(404, 'Not found', CORS_PUBLIC)

  const isEpub = key.endsWith('.epub')
  const ranged = rangeable(key)
  const headers: Record<string, string> = {
    ...CORS_PUBLIC,
    ETag: head.httpEtag,
    'Content-Type': contentTypeFor(key),
    'Cache-Control': cacheControlFor(key, url),
  }

  const ifNoneMatch = req.headers.get('If-None-Match')
  if (ifNoneMatch !== null && ifNoneMatch.split(',').map((s) => s.trim()).includes(head.httpEtag)) {
    return new Response(null, { status: 304, headers })
  }

  let status = 200
  let offset = 0
  let length = head.size
  if (ranged) {
    headers['Accept-Ranges'] = 'bytes'
    const range = parseRange(req.headers.get('Range'), head.size)
    if (range === 'unsatisfiable') {
      return textResponse(416, 'Range not satisfiable', { ...headers, 'Content-Range': `bytes */${head.size}` })
    }
    if (range) {
      status = 206
      offset = range.start
      length = range.end - range.start + 1
      headers['Content-Range'] = `bytes ${range.start}-${range.end}/${head.size}`
    }
  }
  headers['Content-Length'] = String(length)

  if (isEpub && url.searchParams.get('download') === '1') {
    const name = await downloadName(bucket, key)
    headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`
  }

  if (req.method === 'HEAD') return new Response(null, { status, headers })

  const obj = await bucket.get(key, status === 206 ? { range: { offset, length } } : undefined)
  if (!obj || !('body' in obj)) return textResponse(404, 'Not found', CORS_PUBLIC)
  return new Response(obj.body, { status, headers })
}

/** Parses a single `bytes=a-b`, `bytes=a-` or `bytes=-n` range. Other syntax is ignored (null). */
function parseRange(header: string | null, size: number): ByteRange | null | 'unsatisfiable' {
  if (header === null) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!m) return null
  const [, a, b] = m
  if (a === '' && b === '') return null
  if (size === 0) return 'unsatisfiable'

  if (a === '') {
    const suffix = Number(b)
    if (suffix === 0) return 'unsatisfiable'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }

  const start = Number(a)
  if (start >= size) return 'unsatisfiable'
  if (b === '') return { start, end: size - 1 }

  const end = Number(b)
  if (end < start) return null
  return { start, end: Math.min(end, size - 1) }
}

/** Title from `books/<slug>/metadata.json` + `.epub`, else the object's own file name. */
async function downloadName(bucket: Bucket, key: string): Promise<string> {
  const fileName = key.slice(key.lastIndexOf('/') + 1)
  const slug = key.split('/')[1]
  try {
    const meta = await bucket.get(`books/${slug}/metadata.json`)
    if (meta && 'text' in meta) {
      const json: unknown = JSON.parse(await meta.text())
      if (typeof json === 'object' && json !== null && 'title' in json) {
        const title = json.title
        if (typeof title === 'string' && title.trim() !== '') return `${title.trim()}.epub`
      }
    }
  } catch {
    // unreadable or malformed metadata: fall through to the file name
  }
  return fileName
}

/** Objects that answer `Range` requests: EPUBs and the VieNeu files under `tts/vieneu-*\/`. */
function rangeable(key: string): boolean {
  return key.endsWith('.epub') || /^tts\/vieneu-[^/]+\/.+/.test(key)
}

function contentTypeFor(key: string): string {
  if (key.endsWith('.json')) return 'application/json; charset=utf-8'
  if (key.endsWith('.jpg')) return 'image/jpeg'
  if (key.endsWith('.epub')) return 'application/epub+zip'
  if (key.endsWith('.wasm')) return 'application/wasm'
  if (key.endsWith('.onnx') || key.endsWith('.bin')) return 'application/octet-stream'
  return 'application/octet-stream'
}

function cacheControlFor(key: string, url: URL): string {
  if (key === 'catalog.json') return 'public, max-age=60'
  if (key === 'tts/voice-catalog.json') return 'public, max-age=300'
  if (/^tts\/vieneu-v\d+\//.test(key)) return 'public, max-age=31536000, immutable'
  if (url.searchParams.has('v')) return 'public, max-age=31536000, immutable'
  return 'public, max-age=300'
}

const ADMIN_KEY = /^(catalog\.json|books\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(cover\.jpg|metadata\.json|voice_glossary\.json|\2\.epub))$/
const ADMIN_METHODS = 'GET, PUT, DELETE, OPTIONS'
const ADMIN_ALLOWED_HEADERS = 'Authorization, Content-Type, If-Match'

async function handleAdmin(req: Request, url: URL, env: Env): Promise<Response> {
  const origin = req.headers.get('Origin')
  const allowed = env.ADMIN_ORIGINS.split(',').map((o) => o.trim()).filter((o) => o !== '')
  if (origin !== null && !allowed.includes(origin)) {
    return textResponse(403, 'Forbidden', { Vary: 'Origin' })
  }
  const cors: Record<string, string> = origin !== null ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {}

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...cors,
        'Access-Control-Allow-Methods': ADMIN_METHODS,
        'Access-Control-Allow-Headers': ADMIN_ALLOWED_HEADERS,
      },
    })
  }

  if (!isAuthorized(req, env.ADMIN_TOKEN)) {
    return textResponse(401, 'Unauthorized', { ...cors, 'WWW-Authenticate': 'Bearer' })
  }

  if (url.pathname === '/admin/list') {
    if (req.method !== 'GET') return textResponse(405, 'Method not allowed', { ...cors, Allow: 'GET, OPTIONS' })
    return listObjects(url, env.BOOKS, cors)
  }

  if (url.pathname === '/admin/listen-stats') {
    if (req.method !== 'GET') return textResponse(405, 'Method not allowed', { ...cors, Allow: 'GET, OPTIONS' })
    return listenStatsGet(url, env, cors)
  }

  if (url.pathname === '/admin/site-stats') {
    if (req.method !== 'GET') return textResponse(405, 'Method not allowed', { ...cors, Allow: 'GET, OPTIONS' })
    return siteStatsGet(url, env, cors)
  }

  let key: string
  try {
    key = decodeURIComponent(url.pathname.slice('/admin/'.length))
  } catch {
    return textResponse(400, 'Bad key', cors)
  }
  if (!ADMIN_KEY.test(key)) return textResponse(400, 'Bad key', cors)

  if (req.method === 'PUT') return putObject(req, key, env.BOOKS, cors)
  if (req.method === 'DELETE') {
    await env.BOOKS.delete(key)
    return new Response(null, { status: 204, headers: cors })
  }
  return textResponse(405, 'Method not allowed', { ...cors, Allow: ADMIN_METHODS })
}

async function putObject(req: Request, key: string, bucket: Bucket, cors: Record<string, string>): Promise<Response> {
  const ifMatch = req.headers.get('If-Match')
  const obj = await bucket.put(key, req.body ?? '', {
    httpMetadata: { contentType: contentTypeFor(key) },
    onlyIf: ifMatch === null ? undefined : { etagMatches: stripQuotes(ifMatch) },
  })
  if (!obj) return textResponse(412, 'Precondition failed', cors)
  return jsonResponse(200, { key, etag: obj.etag, size: obj.size }, cors)
}

const DAY_MS = 86_400_000
const LISTEN_STATS_DEFAULT_BACK_DAYS = 29
const LISTEN_STATS_MAX_SPAN_DAYS = 366

/** `YYYY-MM-DD` that is a real UTC calendar date, or null. */
function parseDay(s: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const t = Date.parse(`${s}T00:00:00Z`)
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s) return null
  return t
}

/** `GET /admin/listen-stats?from=&to=`: daily listen rows in an inclusive UTC range (decision 0012). */
async function listenStatsGet(url: URL, env: Env, cors: Record<string, string>): Promise<Response> {
  const todayMs = Math.floor(Date.now() / DAY_MS) * DAY_MS
  const toParam = url.searchParams.get('to')
  const toMs = toParam === null ? todayMs : parseDay(toParam)
  if (toMs === null) return textResponse(400, 'Bad range', cors)
  const fromParam = url.searchParams.get('from')
  const fromMs = fromParam === null ? toMs - LISTEN_STATS_DEFAULT_BACK_DAYS * DAY_MS : parseDay(fromParam)
  if (fromMs === null) return textResponse(400, 'Bad range', cors)
  if (fromMs > toMs || (toMs - fromMs) / DAY_MS > LISTEN_STATS_MAX_SPAN_DAYS) {
    return textResponse(400, 'Bad range', cors)
  }
  const from = new Date(fromMs).toISOString().slice(0, 10)
  const to = new Date(toMs).toISOString().slice(0, 10)

  if (!env.COUNTS) return textResponse(503, 'Listen stats unavailable', cors)
  try {
    const rows = await listenStore(env.COUNTS).range(from, to)
    return jsonResponse(200, { from, to, rows }, cors)
  } catch {
    return textResponse(503, 'Listen stats unavailable', cors)
  }
}

/** `GET /admin/site-stats?from=&to=`: the admin site statistics body (design.md, Contracts F). */
async function siteStatsGet(url: URL, env: Env, cors: Record<string, string>): Promise<Response> {
  const range = resolveSiteRange(
    {
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
    },
    Date.now(),
  )
  if (range === 'bad') return textResponse(400, 'Bad range', cors)

  if (!env.COUNTS) return textResponse(503, 'Site stats unavailable', cors)
  try {
    const body = await siteStore(env.COUNTS).read(range)
    return jsonResponse(200, body, cors)
  } catch {
    return textResponse(503, 'Site stats unavailable', cors)
  }
}

async function listObjects(url: URL, bucket: Bucket, cors: Record<string, string>): Promise<Response> {
  const prefix = url.searchParams.get('prefix') ?? undefined
  const cursor = url.searchParams.get('cursor') || undefined
  const page = await bucket.list({ prefix, cursor, limit: 1000 })
  const body: {
    objects: { key: string; size: number; etag: string; uploaded: string }[]
    cursor?: string
  } = {
    objects: page.objects.map((o) => ({
      key: o.key,
      size: o.size,
      etag: o.etag,
      uploaded: o.uploaded.toISOString(),
    })),
  }
  if (page.truncated && page.cursor) body.cursor = page.cursor
  return jsonResponse(200, body, cors)
}

/** Constant-time comparison of `Bearer <token>`. An empty configured token never matches. */
function isAuthorized(req: Request, token: string): boolean {
  if (token === '') return false
  const header = req.headers.get('Authorization') ?? ''
  const expected = `Bearer ${token}`
  let diff = header.length ^ expected.length
  const n = Math.max(header.length, expected.length)
  for (let i = 0; i < n; i++) {
    diff |= (header.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0)
  }
  return diff === 0
}

function stripQuotes(etag: string): string {
  return etag.replace(/^"|"$/g, '')
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

function textResponse(status: number, text: string, headers: Record<string, string>): Response {
  return new Response(text, { status, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } })
}
