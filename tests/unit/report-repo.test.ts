import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppDB } from '../../src/db/db'
import { REPORT_THROTTLE_MS, reportState, submitReport } from '../../src/reports/report-repo'
import { setOnline } from '../setup'

let db: AppDB

const input = { book: 'Phàm Nhân Tu Tiên', chapter: 'Chương 12', content: 'Lỗi chính tả' }

beforeEach(async () => {
  db = new AppDB(`t-${crypto.randomUUID()}`)
  await db.open()
  setOnline(true)
})

afterEach(() => {
  vi.restoreAllMocks()
  db.close()
})

describe('report repo', () => {
  it('error-report.send.offline: stores one errorReport.submit op and no network call', async () => {
    setOnline(false)
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const result = await submitReport(db, input, 1000)

    expect(result.kind).toBe('saved')
    expect(fetchSpy).not.toHaveBeenCalled()
    const ops = await db.outbox.toArray()
    expect(ops).toHaveLength(1)
    expect(ops[0]).toMatchObject({
      type: 'errorReport.submit',
      entity: 'errorReports',
      payload: input,
    })
    if (result.kind === 'saved') expect(ops[0].id).toBe(result.opId)
    expect(await reportState(db, result.kind === 'saved' ? result.opId : '')).toBe('waiting')
  })

  it('error-report.send.clean: normalises, strips control and format characters, trims and caps lengths', async () => {
    const long = 'a'.repeat(400)
    const result = await submitReport(db, {
      book: '  Tên​  \u0007truyện\n\n  ',
      chapter: `\tChương ${long}`,
      content: `  dòng 1\r\n\r\n\r\n\r\ndòng 2\u0000  ${'b'.repeat(2100)}  `,
    }, 1000)

    expect(result.kind).toBe('saved')
    const [op] = await db.outbox.toArray()
    const payload = op.payload as { book: string; chapter: string; content: string }
    expect(payload.book).toBe('Tên truyện')
    expect(payload.chapter.startsWith('Chương aaa')).toBe(true)
    expect(Array.from(payload.chapter)).toHaveLength(300)
    expect(payload.content.startsWith('dòng 1\n\ndòng 2 bbb')).toBe(true)
    expect(payload.content.includes('\n\n\n')).toBe(false)
    expect(Array.from(payload.content)).toHaveLength(2000)
    expect(payload.content).toBe(payload.content.trim())
  })

  it('error-report.send.clean: NFC-normalises decomposed Vietnamese', async () => {
    const decomposed = 'Chương'.normalize('NFD')
    await submitReport(db, { book: 'Truyện', chapter: decomposed, content: '' }, 1000)
    const [op] = await db.outbox.toArray()
    expect((op.payload as { chapter: string }).chapter).toBe('Chương')
    expect((op.payload as { chapter: string }).chapter.normalize('NFC')).toBe('Chương')
  })

  it('error-report.send.missing: a blank book is refused, writes nothing', async () => {
    const result = await submitReport(db, { book: '   ', chapter: 'Chương 1', content: '' }, 1000)

    expect(result).toEqual({ kind: 'missing-book' })
    expect(await db.outbox.count()).toBe(0)
    expect(await db.settings.count()).toBe(0)
  })

  it('error-report.send.missing: a blank chapter is refused, writes nothing', async () => {
    const result = await submitReport(db, { book: 'Truyện', chapter: '​  ', content: 'x' }, 1000)

    expect(result).toEqual({ kind: 'missing-chapter' })
    expect(await db.outbox.count()).toBe(0)
    expect(await db.settings.count()).toBe(0)
  })

  it('error-report.send.throttle: a second report within 10 s is refused with the wait, and nothing is written', async () => {
    const first = await submitReport(db, input, 1000)
    expect(first.kind).toBe('saved')
    await db.outbox.clear()

    const second = await submitReport(db, input, 1000 + REPORT_THROTTLE_MS - 1)

    expect(second).toEqual({ kind: 'too-soon', waitSeconds: 1 })
    expect(await db.outbox.count()).toBe(0)
    expect((await db.settings.get('errorReport.lastAt'))?.value).toBe(1000)
  })

  it('error-report.send.throttle: a report 10 s later is saved', async () => {
    await submitReport(db, input, 1000)
    const again = await submitReport(db, input, 1000 + REPORT_THROTTLE_MS)
    expect(again.kind).toBe('saved')
    expect(await db.outbox.count()).toBe(2)
  })

  it('error-report.send.throttle: a last-sent time in the future does not throttle', async () => {
    await db.settings.put({ key: 'errorReport.lastAt', value: 999_999_999, updatedAt: 1 })
    const result = await submitReport(db, input, 1000)
    expect(result.kind).toBe('saved')
  })

  it('error-report.send.busy: two submits fired together store exactly one report', async () => {
    const [a, b] = await Promise.all([
      submitReport(db, input, 5000),
      submitReport(db, input, 5000),
    ])

    const kinds = [a.kind, b.kind].sort()
    expect(kinds).toEqual(['saved', 'too-soon'])
    expect(await db.outbox.count()).toBe(1)
  })

  it('error-report.send.write-failure: a failing outbox write stores neither op nor lastAt', async () => {
    vi.spyOn(db.outbox, 'add').mockRejectedValueOnce(new Error('quota'))

    await expect(submitReport(db, input, 1000)).rejects.toThrow('quota')

    expect(await db.outbox.count()).toBe(0)
    expect(await db.settings.get('errorReport.lastAt')).toBeUndefined()
  })

  it('error-report.send.offline: reportState is sent once the op is gone', async () => {
    const result = await submitReport(db, input, 1000)
    if (result.kind !== 'saved') throw new Error('expected saved')
    await db.outbox.delete(result.opId)
    expect(await reportState(db, result.opId)).toBe('sent')
  })
})
