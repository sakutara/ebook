import { describe, it, expect, afterEach } from 'vitest'
import { AppDB } from '../../src/db/db'
import { BETA_KEY, captureBetaFlag, isBetaDevice, hqOffered } from '../../src/tts/hq-beta'

const dbs: AppDB[] = []
const freshDb = (): AppDB => {
  const db = new AppDB('t-' + crypto.randomUUID())
  dbs.push(db)
  return db
}
afterEach(() => {
  for (const db of dbs.splice(0)) db.close()
})

/** Fake location/history: records every replaceState call. */
function fakeNav(href: string) {
  const replaced: string[] = []
  const loc = { get href() { return href } } as Location
  const hist = {
    state: null,
    replaceState(_s: unknown, _t: string, url: string) {
      replaced.push(url)
      href = new URL(url, 'https://ebook.fiddle.vn').href
    },
  } as unknown as History
  return { loc, hist, replaced, current: () => href }
}

describe('hq beta flag', () => {
  it('audiobook.rollout.flag: ?hq-beta=1 is stored and removed from the address once, keeping the hash', async () => {
    const db = freshDb()
    const nav = fakeNav('https://ebook.fiddle.vn/?hq-beta=1#/read/abc')

    const flagged = await captureBetaFlag(db, nav.loc, nav.hist)

    expect(flagged).toBe(true)
    expect((await db.settings.get(BETA_KEY))?.value).toBe(true)
    expect(nav.replaced).toEqual(['https://ebook.fiddle.vn/#/read/abc'])
    expect(nav.current()).toBe('https://ebook.fiddle.vn/#/read/abc')
    expect(await isBetaDevice(db)).toBe(true)
  })

  it('audiobook.rollout.flag: a later start without the parameter keeps the stored flag and does not touch the address', async () => {
    const db = freshDb()
    const first = fakeNav('https://ebook.fiddle.vn/?hq-beta=1#/')
    await captureBetaFlag(db, first.loc, first.hist)

    const second = fakeNav('https://ebook.fiddle.vn/#/')
    const flagged = await captureBetaFlag(db, second.loc, second.hist)

    expect(flagged).toBe(false)
    expect(second.replaced).toEqual([])
    expect(await isBetaDevice(db)).toBe(true)
  })

  it('audiobook.rollout.flag: without the parameter nothing is stored and the device is not beta', async () => {
    const db = freshDb()
    const nav = fakeNav('https://ebook.fiddle.vn/#/')

    expect(await captureBetaFlag(db, nav.loc, nav.hist)).toBe(false)
    expect(nav.replaced).toEqual([])
    expect(await db.settings.get(BETA_KEY)).toBeUndefined()
    expect(await isBetaDevice(db)).toBe(false)
  })

  it('audiobook.rollout.beta: a beta rollout is offered only on a flagged device', () => {
    expect(hqOffered('beta', false)).toBe(false)
    expect(hqOffered('beta', true)).toBe(true)
  })

  it('audiobook.rollout.beta: an on rollout (or absent field) is offered to every device', () => {
    expect(hqOffered('on', false)).toBe(true)
    expect(hqOffered(undefined, false)).toBe(true)
  })
})
