import { newId, now, type AppDB } from '../db/db'
import { enqueue } from '../sync/outbox'

/** Minimum gap between two reports on this device (local only, so it applies offline too). */
export const REPORT_THROTTLE_MS = 10_000

/** settings key holding the time of the last saved report. */
const LAST_AT_KEY = 'errorReport.lastAt'

const MAX_LINE = 300
const MAX_CONTENT = 2000

export interface ReportInput { book: string; chapter: string; content: string }

export type ReportResult =
  | { kind: 'saved'; opId: string }
  | { kind: 'missing-book' }
  | { kind: 'missing-chapter' }
  | { kind: 'too-soon'; waitSeconds: number }

/** Keep at most `max` code points. */
function cap(s: string, max: number): string {
  const chars = Array.from(s)
  return chars.length > max ? chars.slice(0, max).join('') : s
}

/** Single line: NFC, whitespace runs to one space, control and format characters dropped, trimmed, capped. */
function cleanLine(raw: string): string {
  const s = raw.normalize('NFC').replace(/\s+/gu, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '')
  return cap(s.replace(/\s+/gu, ' ').trim(), MAX_LINE)
}

/** Multi-line: NFC, newlines kept (at most one blank line), other control and format characters dropped, trimmed, capped. */
function cleanContent(raw: string): string {
  const s = raw
    .normalize('NFC')
    .replace(/\r\n?/gu, '\n')
    .replace(/[^\S\n]+/gu, ' ')
    .replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[^\S\n]*\n[^\S\n]*/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
  return cap(s, MAX_CONTENT)
}

/** Seconds to wait before the next save, or null. A last time in the future does not throttle. */
async function throttleWaitSeconds(db: AppDB, at: number): Promise<number | null> {
  const row = await db.settings.get(LAST_AT_KEY)
  if (!row || typeof row.value !== 'number') return null
  const elapsed = at - row.value
  if (elapsed < 0 || elapsed >= REPORT_THROTTLE_MS) return null
  return Math.max(1, Math.ceil((REPORT_THROTTLE_MS - elapsed) / 1000))
}

/**
 * Validate, clean, throttle and store one error report. The throttle is re-checked, the last-sent
 * time is written and the errorReport.submit op is queued in one transaction. A refused report
 * writes nothing. The Dexie table is not used: the op payload is the whole record.
 */
export async function submitReport(
  db: AppDB,
  input: ReportInput,
  at: number = now(),
): Promise<ReportResult> {
  const book = cleanLine(input.book)
  if (book === '') return { kind: 'missing-book' }
  const chapter = cleanLine(input.chapter)
  if (chapter === '') return { kind: 'missing-chapter' }
  const content = cleanContent(input.content)
  return db.transaction('rw', db.settings, db.outbox, async (): Promise<ReportResult> => {
    const waitSeconds = await throttleWaitSeconds(db, at)
    if (waitSeconds !== null) return { kind: 'too-soon', waitSeconds }
    await db.settings.put({ key: LAST_AT_KEY, value: at, updatedAt: at })
    const op = await enqueue(db, {
      type: 'errorReport.submit',
      entity: 'errorReports',
      entityId: newId(),
      payload: { book, chapter, content },
    })
    return { kind: 'saved', opId: op.id }
  })
}

/** 'sent' once the outbox op is gone (the sync engine removed it after a successful POST). */
export async function reportState(db: AppDB, opId: string): Promise<'sent' | 'waiting'> {
  const op = await db.outbox.get(opId)
  return op ? 'waiting' : 'sent'
}
