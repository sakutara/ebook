import { afterEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { AppDB } from '../../src/db/db'

const opened: AppDB[] = []

function freshName() {
  return 't-' + crypto.randomUUID()
}

/** Raw Dexie v7 chain, copied from the shipped v1..v7 blocks, to seed a pre-v8 database. */
function openV7(name: string) {
  const v7 = new Dexie(name)
  v7.version(1).stores({ settings: 'key', outbox: 'id, createdAt' })
  v7.version(2).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: 'bookId',
    progress: 'id, bookId, normTitle, updatedAt',
  })
  v7.version(3).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: 'bookId',
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
  })
  v7.version(4).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
  })
  v7.version(5).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
  })
  v7.version(6).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
    audioTracks: 'id, kind, createdAt',
  })
  v7.version(7).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
    audioTracks: 'id, kind, createdAt',
    listenQueue: '++seq, day',
  })
  return v7
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close()
    await db.delete()
  }
})

describe('db.v8', () => {
  it('site-analytics.queue.aggregate: v7 database upgrades to v8 with data intact and siteQueue keyed by key, indexed by day', async () => {
    const name = freshName()
    const v7 = openV7(name)
    await v7.open()
    await v7.table('settings').put({ key: 'theme', value: 'dark', updatedAt: 1 })
    await v7.table('books').put({
      id: 'b1', name: 'b1.epub', title: 'Truyện', normTitle: 'truyen', author: 'A', normAuthor: 'a',
      genres: [], description: '', size: 10, modifiedTime: 1, md5: 'm', inDrive: 1, lastSeenAt: 1, updatedAt: 1,
    })
    await v7.table('progress').put({
      id: 'b1', bookId: 'b1', normTitle: 'truyen', cfi: 'c', snippet: 's', sectionIndex: 2,
      sectionHref: 'h', sectionFraction: 0.5, fraction: 0.25, bookMd5: 'm', updatedAt: 5, deleted: 0,
    })
    await v7.table('storyRequests').put({
      id: 'r1', key: 'truyen', title: 'Truyện', author: 'A', createdAt: 1, sentAt: null, updatedAt: 1, deleted: 0,
    })
    await v7.table('audioTracks').put({
      id: 'a1', kind: 'music', name: 'x.mp3', blob: new Blob(['x']), size: 1, createdAt: 1,
    })
    await v7.table('listenQueue').add({ day: '2026-12-01', bookId: 'b1', seconds: 30 })
    v7.close()

    const db = new AppDB(name)
    opened.push(db)
    await db.open()

    expect(db.verno).toBe(8)
    expect(db.tables.map((t) => t.name)).toEqual(expect.arrayContaining(['siteQueue', 'listenQueue']))
    expect(await db.settings.get('theme')).toMatchObject({ value: 'dark' })
    expect(await db.books.get('b1')).toMatchObject({ title: 'Truyện', inDrive: 1 })
    expect(await db.progress.get('b1')).toMatchObject({ cfi: 'c', fraction: 0.25 })
    expect(await db.storyRequests.get('r1')).toMatchObject({ key: 'truyen' })
    expect(await db.audioTracks.get('a1')).toMatchObject({ kind: 'music' })
    expect(await db.table('listenQueue').count()).toBe(1)

    await db.siteQueue.put({ key: '2026-12-01|pv||', day: '2026-12-01', event: 'pv', book: '', dim: '', n: 3 })
    await db.siteQueue.put({ key: '2026-12-01|pv||', day: '2026-12-01', event: 'pv', book: '', dim: '', n: 4 })
    expect(await db.siteQueue.count()).toBe(1)
    expect(await db.siteQueue.where('day').equals('2026-12-01').count()).toBe(1)
    expect(await db.siteQueue.get('2026-12-01|pv||')).toMatchObject({ n: 4 })
  })
})
