import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import { getRequestFormConfig, type RequestFormConfig } from '../../src/config'
import { submitRequest } from '../../src/requests/request-repo'
import { createFormAdapter } from '../../src/sync/form-adapter'
import { RequestPage } from '../../src/ui/request/RequestPage'

const CFG: RequestFormConfig = { formId: 'test-form', entryTitle: '111', entryAuthor: '222', entryEmail: '444' }
let db: AppDB

beforeEach(() => {
  db = new AppDB(`request-email-test-${crypto.randomUUID()}`)
})

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 20))
  cleanup()
  db.close()
  await db.delete()
})

async function postedBody(email?: string): Promise<URLSearchParams> {
  await submitRequest(db, { title: 'Đấu Phá', author: '', email })
  const fetchFn = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response())
  await createFormAdapter(db, CFG, fetchFn as typeof fetch).push(await db.outbox.toArray())
  return new URLSearchParams(fetchFn.mock.calls[0][1]?.body as string)
}

describe('story request email', () => {
  it('story-request.email.config: reads the entry id', () => {
    const env = { VITE_REQUEST_FORM_ID: 'f', VITE_REQUEST_ENTRY_TITLE: '1', VITE_REQUEST_ENTRY_EMAIL: 'entry.444' }
    expect(getRequestFormConfig(env)?.entryEmail).toBe('444')
  })

  it('story-request.email.sent: posts the trimmed email to its entry', async () => {
    expect((await postedBody('  ban@example.com ')).get('entry.444')).toBe('ban@example.com')
  })

  it('story-request.email.optional: omits the entry when left empty', async () => {
    expect((await postedBody('')).has('entry.444')).toBe(false)
  })

  it('story-request.email.invalid: shows a message and saves nothing', async () => {
    render(<RequestPage db={db} formConfig={CFG} flush={async () => {}} />)
    fireEvent.input(screen.getByLabelText('Tên truyện'), { target: { value: 'Đấu Phá' } })
    fireEvent.input(screen.getByLabelText('Email (tùy chọn)'), { target: { value: 'ban@' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }))
    expect(await screen.findByText('Email không hợp lệ')).toBeTruthy()
    expect(await db.storyRequests.count()).toBe(0)
  })

  it('story-request.email.hidden: no field when the entry id is not configured', () => {
    render(<RequestPage db={db} formConfig={{ ...CFG, entryEmail: undefined }} flush={async () => {}} />)
    expect(screen.queryByLabelText('Email (tùy chọn)')).toBeNull()
  })
})
