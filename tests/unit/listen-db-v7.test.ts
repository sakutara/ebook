import { afterEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { AppDB } from '../../src/db/db'

const opened: AppDB[] = []

function freshName() {
  return 't-' + crypto.randomUUID()
}

/** Raw Dexie v6 chain, copied from the shipped v1..v6 blocks, to seed a pre-v7 database. */
function openV6(name: string) {
  const v6 = new Dexie(name)
  v6.version(1).stores({ settings: 'key', outbox: 'id, createdAt' })
  v6.version(2).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: 'bookId',
    progress: 'id, bookId, normTitle, updatedAt',
  })
  v6.version(3).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: 'bookId',
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
  })
  v6.version(4).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
  })
  v6.version(5).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
  })
  v6.version(6).stores({
    settings: 'key',
    outbox: 'id, createdAt',
    books: 'id, normTitle, inDrive, lastSeenAt',
    bookFiles: 'bookId, cachedAt, lastOpenedAt',
    covers: null,
    progress: 'id, bookId, normTitle, updatedAt',
    storyRequests: 'id, &key, createdAt',
    audioTracks: 'id, kind, createdAt',
  })
  return v6
}

afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close()
    await db.delete()
  }
})

describe('db.v7', () => {
  it('listen-stats.db.v7: v6 database upgrades with data intact and listenQueue exists', async () => {
    const name = freshName()
    const v6 = openV6(name)
    await v6.open()
    await v6.table('settings').put({ key: 'theme', value: 'dark', updatedAt: 1 })
    await v6.table('books').put({
      id: 'b1', name: 'b1.epub', title: 'Truyện', normTitle: 'truyen', author: 'A', normAuthor: 'a',
      genres: [], description: '', size: 10, modifiedTime: 1, md5: 'm', inDrive: 1, lastSeenAt: 1, updatedAt: 1,
    })
    await v6.table('progress').put({
      id: 'b1', bookId: 'b1', normTitle: 'truyen', cfi: 'c', snippet: 's', sectionIndex: 2,
      sectionHref: 'h', sectionFraction: 0.5, fraction: 0.25, bookMd5: 'm', updatedAt: 5, deleted: 0,
    })
    await v6.table('storyRequests').put({
      id: 'r1', key: 'truyen', title: 'Truyện', author: 'A', createdAt: 1, sentAt: null, updatedAt: 1, deleted: 0,
    })
    await v6.table('audioTracks').put({
      id: 'a1', kind: 'music', name: 'x.mp3', blob: new Blob(['x']), size: 1, createdAt: 1,
    })
    v6.close()

    const db = new AppDB(name)
    opened.push(db)
    await db.open()

    expect(db.verno).toBe(8)
    expect(db.tables.map((t) => t.name)).toContain('listenQueue')
    expect(await db.settings.get('theme')).toMatchObject({ value: 'dark' })
    expect(await db.books.get('b1')).toMatchObject({ title: 'Truyện', inDrive: 1 })
    expect(await db.progress.get('b1')).toMatchObject({ cfi: 'c', fraction: 0.25 })
    expect(await db.storyRequests.get('r1')).toMatchObject({ key: 'truyen' })
    expect(await db.audioTracks.get('a1')).toMatchObject({ kind: 'music' })
  })
})
