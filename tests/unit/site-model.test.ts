import { describe, expect, it } from 'vitest'
import {
  BOOK_SLUG,
  isoWeek,
  monthOf,
  queueKey,
  userTouch,
  vnDay,
  type SiteCount,
  type UserState,
} from '../../src/stats/site-model'

// Vietnam is UTC+7 with no DST: 17:00 UTC is 00:00 the next day in VN.
const utc = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min)

describe('site-analytics.day.boundary', () => {
  it('site-analytics.day.boundary: 23:30 and 00:30 VN fall on different days', () => {
    const lateEvening = utc(2026, 12, 8, 16, 30) // 23:30 VN on 2026-12-08
    const nextMorning = utc(2026, 12, 8, 17, 30) // 00:30 VN on 2026-12-09
    expect(vnDay(lateEvening)).toBe('2026-12-08')
    expect(vnDay(nextMorning)).toBe('2026-12-09')
  })

  it('site-analytics.day.boundary: switches exactly at 17:00 UTC', () => {
    expect(vnDay(utc(2026, 12, 8, 16, 59))).toBe('2026-12-08')
    expect(vnDay(utc(2026, 12, 8, 17, 0))).toBe('2026-12-09')
  })
})

describe('site-analytics.day.iso-week', () => {
  it('site-analytics.day.iso-week: 2026-12-28 is 2026-W53', () => {
    expect(isoWeek('2026-12-28')).toBe('2026-W53')
  })

  it('site-analytics.day.iso-week: 2027-01-04 is 2027-W01', () => {
    expect(isoWeek('2027-01-04')).toBe('2027-W01')
  })

  it('pads single-digit weeks and maps Sunday to the week it ends', () => {
    expect(isoWeek('2026-11-16')).toBe('2026-W47') // Monday
    expect(isoWeek('2026-11-22')).toBe('2026-W47') // Sunday
    expect(isoWeek('2026-01-05')).toBe('2026-W02')
  })
})

describe('monthOf and queueKey', () => {
  it('monthOf returns YYYY-MM', () => {
    expect(monthOf('2026-11-30')).toBe('2026-11')
  })

  it('queueKey joins day, event, book and dim with |', () => {
    const c: Omit<SiteCount, 'n'> = { day: '2026-12-08', event: 'pv', book: '', dim: 'library' }
    expect(queueKey(c)).toBe('2026-12-08|pv||library')
    expect(queueKey({ ...c, event: 'dl.ok', book: 'mot-thu' })).toBe('2026-12-08|dl.ok|mot-thu|library')
  })
})

describe('BOOK_SLUG', () => {
  it('accepts lowercase slugs up to 120 chars', () => {
    expect(BOOK_SLUG.test('mot-thu-2')).toBe(true)
    expect(BOOK_SLUG.test('a'.repeat(120))).toBe(true)
  })

  it('rejects empty, uppercase, edge hyphens and over-long slugs', () => {
    expect(BOOK_SLUG.test('')).toBe(false)
    expect(BOOK_SLUG.test('Mot')).toBe(false)
    expect(BOOK_SLUG.test('-mot')).toBe(false)
    expect(BOOK_SLUG.test('mot-')).toBe(false)
    expect(BOOK_SLUG.test('a'.repeat(121))).toBe(false)
  })
})

describe('site-analytics.users.same-day', () => {
  it('site-analytics.users.same-day: a second touch on the same day is a no-op', () => {
    const first = userTouch(null, utc(2026, 12, 8, 2))
    expect(first).not.toBeNull()
    const again = userTouch(first!.state, utc(2026, 12, 8, 9))
    expect(again).toBeNull()
  })
})

describe('site-analytics.users.new-then-returning', () => {
  it('site-analytics.users.new-then-returning: day 1 is new + active + week + month', () => {
    const r = userTouch(null, utc(2026, 11, 16, 3)) // Mon 2026-11-16 VN
    expect(r).not.toBeNull()
    expect(r!.counts.map((c) => [c.event, c.dim, c.n]).sort()).toEqual(
      [
        ['user.active', '', 1],
        ['user.month', '', 1],
        ['user.new', '', 1],
        ['user.week', '2026-W47', 1],
      ].sort(),
    )
    expect(r!.counts.every((c) => c.day === '2026-11-16')).toBe(true)
    expect(r!.state).toEqual({ first: '2026-11-16', day: '2026-11-16', week: '2026-W47', month: '2026-11' })
  })

  it('site-analytics.users.new-then-returning: day 2 of the same week has only user.active', () => {
    const day1 = userTouch(null, utc(2026, 11, 16, 3))!
    const day2 = userTouch(day1.state, utc(2026, 11, 17, 3))
    expect(day2).not.toBeNull()
    expect(day2!.counts.map((c) => c.event)).toEqual(['user.active'])
    expect(day2!.counts[0]).toMatchObject({ day: '2026-11-17', dim: '', n: 1 })
  })
})

describe('site-analytics.users.cohort', () => {
  it('site-analytics.users.cohort: first seen W45, first active W47 counts user.week dim 2026-W45', () => {
    const state: UserState = { first: '2026-11-04', day: '2026-11-04', week: '2026-W45', month: '2026-11' }
    const r = userTouch(state, utc(2026, 11, 17, 3)) // Tue 2026-11-17 is W47
    expect(r).not.toBeNull()
    const week = r!.counts.find((c) => c.event === 'user.week')
    expect(week).toMatchObject({ day: '2026-11-17', dim: '2026-W45', n: 1 })
    expect(r!.state.first).toBe('2026-11-04')
    expect(r!.state.week).toBe('2026-W47')
  })
})

describe('site-analytics.users.cleared', () => {
  it('site-analytics.users.cleared: no stored state counts as user.new again', () => {
    const r = userTouch(null, utc(2026, 12, 8, 3))
    expect(r!.counts.map((c) => c.event)).toContain('user.new')
  })
})

describe('userTouch transitions', () => {
  it('new week fires user.week with the cohort of first, without user.month', () => {
    // last touch Sun 2026-11-29 (W48); now Mon 2026-11-30 (W49), same month
    const state: UserState = { first: '2026-11-02', day: '2026-11-29', week: '2026-W48', month: '2026-11' }
    const r = userTouch(state, utc(2026, 11, 30, 3))
    expect(r).not.toBeNull()
    expect(r!.state.week).toBe('2026-W49')
    const events = r!.counts.map((c) => c.event)
    expect(events).toEqual(expect.arrayContaining(['user.active', 'user.week']))
    expect(events).not.toContain('user.month')
    expect(r!.counts.find((c) => c.event === 'user.week')).toMatchObject({ dim: '2026-W45', n: 1 })
  })

  it('new month fires user.month and not user.week within the same ISO week', () => {
    const state: UserState = { first: '2026-11-25', day: '2026-11-30', week: isoWeek('2026-11-30'), month: '2026-11' }
    const r = userTouch(state, utc(2026, 11, 30, 18)) // VN 2026-12-01 01:00, same ISO week as 11-30
    expect(r).not.toBeNull()
    expect(r!.state.month).toBe('2026-12')
    const events = r!.counts.map((c) => c.event)
    expect(events).toContain('user.month')
    expect(events).not.toContain('user.week')
  })

  it('clock moved back (now before stored day) returns null', () => {
    const state: UserState = { first: '2026-12-01', day: '2026-12-08', week: '2026-W50', month: '2026-12' }
    expect(userTouch(state, utc(2026, 12, 2, 3))).toBeNull()
  })
})
