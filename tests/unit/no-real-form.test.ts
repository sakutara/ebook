import { afterEach, describe, expect, it, vi } from 'vitest'
import playwrightConfig from '../../playwright.config'

// The host ends in `.invalid` so that, if the guard were missing, this RED run could never reach
// the real Google Form: the name never resolves. The guard matches on `docs.google.com` anyway.
const FORM_URL = 'https://docs.google.com.invalid/forms/d/e/test/formResponse'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

describe('error-report.config.isolated: unit fetch guard', () => {
  it('error-report.config.isolated: a docs.google.com request that the test did not stub throws', async () => {
    await expect(fetch(FORM_URL)).rejects.toThrow(/docs\.google\.com/)
  })

  it('error-report.config.isolated: an injected fetch replaces the guard and still works', async () => {
    const injected = vi.fn(async () => new Response('ok', { status: 200 }))
    globalThis.fetch = injected as unknown as typeof fetch

    const res = await fetch(FORM_URL, { method: 'POST' })

    expect(injected).toHaveBeenCalledTimes(1)
    expect(res.status).toBe(200)
  })
})

describe('error-report.config.test-values: Playwright e2e build env', () => {
  it('error-report.config.test-values: the e2e web server sets the four VITE_REPORT_* test values', () => {
    const servers = Array.isArray(playwrightConfig.webServer)
      ? playwrightConfig.webServer
      : [playwrightConfig.webServer]
    const appServer = servers.find((s) => s?.port === 4173)
    expect(appServer?.env).toMatchObject({
      VITE_REPORT_FORM_ID: 'test-report-form',
      VITE_REPORT_ENTRY_BOOK: '444',
      VITE_REPORT_ENTRY_CHAPTER: '555',
      VITE_REPORT_ENTRY_CONTENT: '666',
    })
  })
})
