import { describe, expect, it } from 'vitest'
import { userTouch, type AppMode, type UserState } from '../../src/stats/site-model'

// Vietnam is UTC+7 with no DST: 03:00 UTC is 10:00 the same day in VN.
const utc = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min)
const ctx = (mode: AppMode, version: string) => ({ mode, version })

const DAY1 = utc(2026, 11, 16, 3) // Mon 2026-11-16 VN, first ever touch
const DAY2 = utc(2026, 11, 17, 3) // Tue 2026-11-17 VN, same ISO week and month

describe('site-analytics.p2.mode', () => {
  it('site-analytics.p2.mode: a new device with ctx counts user.mode and user.ver after the P1 counts', () => {
    const r = userTouch(null, DAY1, ctx('standalone', '1.2.3'))
    expect(r).not.toBeNull()
    expect(r!.counts.map((c) => c.event)).toEqual([
      'user.new',
      'user.active',
      'user.week',
      'user.month',
      'user.mode',
      'user.ver',
    ])
    expect(r!.counts.find((c) => c.event === 'user.mode')).toMatchObject({
      day: '2026-11-16',
      book: '',
      dim: 'standalone',
      n: 1,
    })
    expect(r!.counts.find((c) => c.event === 'user.ver')).toMatchObject({
      day: '2026-11-16',
      book: '',
      dim: '1.2.3',
      n: 1,
    })
  })

  it('site-analytics.p2.mode: a returning device adds user.mode and user.ver after user.active', () => {
    const day1 = userTouch(null, DAY1)!
    const r = userTouch(day1.state, DAY2, ctx('browser', '10.0.1'))
    expect(r).not.toBeNull()
    expect(r!.counts.map((c) => [c.event, c.dim, c.n])).toEqual([
      ['user.active', '', 1],
      ['user.mode', 'browser', 1],
      ['user.ver', '10.0.1', 1],
    ])
    expect(r!.counts.every((c) => c.day === '2026-11-17')).toBe(true)
  })

  it('site-analytics.p2.mode: the same device touched twice in one day counts mode and version once', () => {
    const first = userTouch(null, DAY1, ctx('standalone', '1.2.3'))
    const again = userTouch(first!.state, utc(2026, 11, 16, 9), ctx('standalone', '1.2.3'))
    expect(again).toBeNull()
  })

  it('site-analytics.p2.mode: a clock moved back with ctx returns null', () => {
    const state: UserState = { first: '2026-12-01', day: '2026-12-08', week: '2026-W50', month: '2026-12' }
    expect(userTouch(state, utc(2026, 12, 2, 3), ctx('standalone', '1.2.3'))).toBeNull()
  })

  it('site-analytics.p2.mode: without ctx the counts are the P1 counts only', () => {
    const r = userTouch(null, DAY1)
    expect(r!.counts.map((c) => c.event)).toEqual(['user.new', 'user.active', 'user.week', 'user.month'])
    const day2 = userTouch(r!.state, DAY2)
    expect(day2!.counts.map((c) => c.event)).toEqual(['user.active'])
  })
})

describe('site-analytics.p2.bad-version', () => {
  it('site-analytics.p2.bad-version: version "dev" counts user.mode but not user.ver', () => {
    const r = userTouch(null, DAY1, ctx('standalone', 'dev'))
    expect(r!.counts.map((c) => c.event)).toEqual(['user.new', 'user.active', 'user.week', 'user.month', 'user.mode'])
    expect(r!.counts.some((c) => c.event === 'user.ver')).toBe(false)
  })

  it('site-analytics.p2.bad-version: versions outside x.y.z with 1-3 digit parts are not counted', () => {
    for (const bad of ['1.2', '1.2.3.4', '1.2.3-beta', 'v1.2.3', '1234.0.0', '1.2.3 ', '']) {
      const r = userTouch(null, DAY1, ctx('browser', bad))
      expect(r!.counts.some((c) => c.event === 'user.ver')).toBe(false)
      expect(r!.counts.some((c) => c.event === 'user.mode' && c.dim === 'browser')).toBe(true)
    }
  })

  it('site-analytics.p2.bad-version: 999.999.999 is a valid version and is counted', () => {
    const r = userTouch(null, DAY1, ctx('browser', '999.999.999'))
    expect(r!.counts.find((c) => c.event === 'user.ver')).toMatchObject({ dim: '999.999.999', n: 1 })
  })
})
