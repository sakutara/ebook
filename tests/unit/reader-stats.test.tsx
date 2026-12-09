import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/preact'
import { AppDB, type Book } from '../../src/db/db'
import { ReaderPage, type ReaderDeps } from '../../src/ui/reader/ReaderPage'
import { CacheError, type CacheDeps, type GetResult } from '../../src/cache/book-cache'
import type { ReaderAdapter } from '../../src/reader/adapter'
import { setSiteStats, type SiteStats } from '../../src/stats/site-stats'
vi.mock('foliate-js/view.js', () => ({}))

let db: AppDB

beforeEach(() => {
  db = new AppDB(`reader-stats-${crypto.randomUUID()}`)
})

afterEach(() => {
  cleanup()
  setSiteStats(null)
  localStorage.clear()
  db.close()
})

function bookRow(id = 'b1'): Book {
  return {
    id,
    name: 'Sách.epub',
    title: 'Sách mẫu',
    normTitle: 'sach mau',
    size: 1,
    modifiedTime: 1,
    md5: 'm1',
    inDrive: 1,
    lastSeenAt: 1,
    updatedAt: 1,
  }
}

function fakeStats() {
  return {
    pageView: vi.fn(),
    opened: vi.fn(),
    openFailed: vi.fn(),
    download: vi.fn(),
    appError: vi.fn(),
    touch: vi.fn(),
  } satisfies Record<keyof SiteStats, unknown>
}

function fakeAdapter() {
  return {
    open: vi.fn(async (_file: File) => {}),
    sections: vi.fn((): { href: string }[] => [{ href: 'c1' }]),
    toc: vi.fn((): { label: string; href: string }[] => [{ label: 'Chương 1', href: 'c1' }]),
    goTo: vi.fn(async () => true),
    goToFraction: vi.fn(async () => {}),
    textAt: vi.fn(async (): Promise<string | null> => null),
    findInSection: vi.fn(async (): Promise<string | null> => null),
    next: vi.fn(async () => {}),
    prev: vi.fn(async () => {}),
    setPrefs: vi.fn((_css: string) => {}),
    onRelocate: vi.fn(() => () => {}),
    destroy: vi.fn(() => {}),
  }
}

function okFile(): GetResult {
  return { blob: new Blob(['x']), md5: 'm1', usedOld: false }
}

function harness() {
  const adapter = fakeAdapter()
  const createAdapter = vi.fn(async (_c: HTMLElement) => adapter as unknown as ReaderAdapter)
  const getFile = vi.fn(async (_d: CacheDeps, _id: string) => okFile())
  const stats = fakeStats()
  setSiteStats(stats)
  const deps: ReaderDeps = {
    db,
    cacheDeps: { db, source: null },
    createAdapter: createAdapter as unknown as ReaderDeps['createAdapter'],
    getFile: getFile as unknown as ReaderDeps['getFile'],
    onNotice: vi.fn(),
    onBack: vi.fn(),
  }
  return { deps, adapter, createAdapter, getFile, stats }
}

describe('reader stats', () => {
  it('site-analytics.open.ok: a saved book counts one open when the view is ready', async () => {
    await db.books.put(bookRow())
    const h = harness()
    render(<ReaderPage id="b1" {...h.deps} />)
    await waitFor(() => expect(h.adapter.onRelocate).toHaveBeenCalled())
    await waitFor(() => expect(h.stats.opened).toHaveBeenCalledTimes(1))
    expect(h.stats.opened).toHaveBeenCalledWith('b1')
    expect(h.stats.openFailed).not.toHaveBeenCalled()
  })

  it('site-analytics.open.corrupt: a file that fails to parse counts open.fail corrupt and keeps the error view', async () => {
    await db.books.put(bookRow())
    const h = harness()
    h.adapter.open.mockRejectedValueOnce(new Error('bad zip'))
    render(<ReaderPage id="b1" {...h.deps} />)
    expect(await screen.findByText('Không tải được truyện')).toBeTruthy()
    expect(h.stats.openFailed).toHaveBeenCalledTimes(1)
    expect(h.stats.openFailed).toHaveBeenCalledWith('b1', 'corrupt', 'parse:Error:bad zip')
    expect(h.stats.opened).not.toHaveBeenCalled()
  })

  it('site-analytics.open.offline: an unsaved book opened offline counts open.fail offline and no download', async () => {
    await db.books.put(bookRow())
    const h = harness()
    h.getFile.mockRejectedValueOnce(new CacheError('offline'))
    render(<ReaderPage id="b1" {...h.deps} />)
    expect(await screen.findByText('Cần kết nối mạng để tải truyện này lần đầu')).toBeTruthy()
    expect(h.stats.openFailed).toHaveBeenCalledTimes(1)
    expect(h.stats.openFailed).toHaveBeenCalledWith('b1', 'offline', 'get:CacheError(offline):offline')
    expect(h.stats.download).not.toHaveBeenCalled()
    expect(h.stats.opened).not.toHaveBeenCalled()
  })

  it.each([
    ['not-found', new CacheError('not-found'), 'not-found', 'get:CacheError(not-found):not-found'],
    ['network', new CacheError('network'), 'download', 'get:CacheError(network):network'],
    ['quota', new CacheError('quota'), 'quota', 'get:CacheError(quota):quota'],
    ['plain error', new Error('boom'), 'other', 'get:Error:boom'],
  ])('site-analytics.open.fail: getFile failure (%s) counts open.fail with reason %s', async (_name, err, reason, detail) => {
    await db.books.put(bookRow())
    const h = harness()
    h.getFile.mockRejectedValueOnce(err)
    render(<ReaderPage id="b1" {...h.deps} />)
    await waitFor(() => expect(h.stats.openFailed).toHaveBeenCalledTimes(1))
    expect(h.stats.openFailed).toHaveBeenCalledWith('b1', reason, detail)
  })

  it('site-analytics.open.fail: an unexpected failure in adapter init counts open.fail adapter with detail', async () => {
    await db.books.put(bookRow())
    const h = harness()
    const deps = {
      ...h.deps,
      createAdapter: vi.fn(async () => {
        throw new Error('engine down')
      }) as unknown as ReaderDeps['createAdapter'],
    }
    render(<ReaderPage id="b1" {...deps} />)
    expect(await screen.findByText('Không tải được truyện')).toBeTruthy()
    expect(h.stats.openFailed).toHaveBeenCalledTimes(1)
    expect(h.stats.openFailed).toHaveBeenCalledWith('b1', 'adapter', 'adapter:Error:engine down')
    expect(h.stats.opened).not.toHaveBeenCalled()
  })

  it('site-analytics.open.ok: a retry that reaches ready counts one more open, the failed load counted one open.fail', async () => {
    await db.books.put(bookRow())
    const h = harness()
    h.getFile.mockRejectedValueOnce(new CacheError('network'))
    render(<ReaderPage id="b1" {...h.deps} />)
    expect(await screen.findByText('Không tải được truyện')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }))
    await waitFor(() => expect(h.stats.opened).toHaveBeenCalledTimes(1))
    expect(h.stats.openFailed).toHaveBeenCalledTimes(1)
    expect(h.stats.openFailed).toHaveBeenCalledWith('b1', 'download', 'get:CacheError(network):network')
  })
})
