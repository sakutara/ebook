import type { ReportFormConfig, RequestFormConfig } from '../config'
import type { AppDB } from '../db/db'
import { markSent } from '../requests/request-repo'
import type { PushResult, SyncAdapter } from './adapters'
import type { OutboxOp } from './outbox'

interface StoryRequestPayload {
  title: string
  author: string
  originalTitle?: string
  language?: string
  email?: string
  key: string
}

interface ErrorReportPayload {
  book: string
  chapter: string
  content: string
}

/**
 * Shared transport for every Google Form adapter: one no-cors urlencoded POST to formResponse.
 * Rejects when the fetch rejects.
 */
async function postForm(fetchFn: typeof fetch, formId: string, fields: Record<string, string>): Promise<void> {
  await fetchFn(`https://docs.google.com/forms/d/e/${formId}/formResponse`, {
    method: 'POST',
    mode: 'no-cors',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  })
}

/**
 * Posts `storyRequest.submit` ops to a Google Form. Ops are sent one at a time; the first
 * rejected fetch stops the batch and the remaining ops are left queued (neither ok nor failed).
 */
export function createFormAdapter(
  db: AppDB,
  cfg: RequestFormConfig | null,
  fetchFn: typeof fetch = fetch,
): SyncAdapter {
  return {
    name: 'google-form',
    async push(ops: OutboxOp[]): Promise<PushResult> {
      if (cfg === null) {
        return { ok: [], failed: ops.map((op) => ({ id: op.id, error: 'form-not-configured' })) }
      }
      const ok: string[] = []
      for (const op of ops) {
        const payload = op.payload as StoryRequestPayload
        const fields: Record<string, string> = { [`entry.${cfg.entryTitle}`]: payload.title }
        if (cfg.entryAuthor) fields[`entry.${cfg.entryAuthor}`] = payload.author
        if (cfg.entryKey) fields[`entry.${cfg.entryKey}`] = payload.key
        if (cfg.entryOriginalTitle && payload.originalTitle) {
          fields[`entry.${cfg.entryOriginalTitle}`] = payload.originalTitle
        }
        if (cfg.entryLanguage && payload.language) fields[`entry.${cfg.entryLanguage}`] = payload.language
        if (cfg.entryEmail && payload.email) fields[`entry.${cfg.entryEmail}`] = payload.email
        try {
          await postForm(fetchFn, cfg.formId, fields)
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err)
          return { ok, failed: [{ id: op.id, error }] }
        }
        await markSent(db, op.entityId)
        ok.push(op.id)
      }
      return { ok, failed: [] }
    },
  }
}

/**
 * Posts `errorReport.submit` ops to the error-report Google Form. The content entry is omitted
 * when empty. Ops are sent one at a time; a rejected fetch fails that op and stops the batch.
 * The op is not removed here: the sync engine drops it on ok, so a failure keeps it queued.
 * No local row is marked: error reports have no table.
 */
export function createErrorReportAdapter(
  cfg: ReportFormConfig | null,
  fetchFn: typeof fetch = fetch,
): SyncAdapter {
  return {
    name: 'error-report-form',
    async push(ops: OutboxOp[]): Promise<PushResult> {
      if (cfg === null) {
        return { ok: [], failed: ops.map((op) => ({ id: op.id, error: 'form-not-configured' })) }
      }
      const ok: string[] = []
      for (const op of ops) {
        const payload = op.payload as ErrorReportPayload
        const fields: Record<string, string> = {
          [`entry.${cfg.entryBook}`]: payload.book,
          [`entry.${cfg.entryChapter}`]: payload.chapter,
        }
        if (cfg.entryContent && payload.content !== '') fields[`entry.${cfg.entryContent}`] = payload.content
        try {
          await postForm(fetchFn, cfg.formId, fields)
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err)
          return { ok, failed: [{ id: op.id, error }] }
        }
        ok.push(op.id)
      }
      return { ok, failed: [] }
    },
  }
}

/** Splits ops by `type` and delegates each group to its adapter, preserving order within a group. */
export function createRoutingAdapter(
  routes: Record<string, SyncAdapter>,
  fallback: SyncAdapter,
): SyncAdapter {
  return {
    name: 'routing',
    async push(ops: OutboxOp[]): Promise<PushResult> {
      const groups = new Map<SyncAdapter, OutboxOp[]>()
      for (const op of ops) {
        const target = Object.prototype.hasOwnProperty.call(routes, op.type) ? routes[op.type] : fallback
        const group = groups.get(target)
        if (group) group.push(op)
        else groups.set(target, [op])
      }
      const result: PushResult = { ok: [], failed: [] }
      for (const [adapter, batch] of groups) {
        const r = await adapter.push(batch)
        result.ok.push(...r.ok)
        result.failed.push(...r.failed)
      }
      return result
    },
  }
}
