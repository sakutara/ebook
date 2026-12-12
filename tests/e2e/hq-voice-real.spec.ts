import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { mockR2 } from './r2-mock'
import { BOOK_ID, TITLE, openFromLibrary, showChrome, waitForReady } from './reader-helpers'

/**
 * Real-model smoke, local only (not in the merge gate).
 *
 * Needs (1) VIENEU_PACK_DIR = a folder holding the 8 pack files by basename, and (2) an app build
 * WITHOUT VITE_TTS_FAKE_VIENEU. The stock playwright.config.ts always sets that flag, so with it
 * this spec skips. Owner run, with a config copy lacking the flag (delete both the top-level
 * process.env line and the webServer env entry):
 *   grep -v VITE_TTS_FAKE_VIENEU playwright.config.ts > playwright.real.config.ts
 *   VIENEU_PACK_DIR=/path/to/pack npx playwright test -c playwright.real.config.ts tests/e2e/hq-voice-real.spec.ts --project=desktop
 * (the shell must not export VITE_TTS_FAKE_VIENEU either).
 */
const PACK_DIR = process.env.VIENEU_PACK_DIR
const FILE_NAMES = [
  'sea_g2p.bin',
  'vieneu_v3_heads.npz',
  'vieneu_backbone_shared.data',
  'vieneu_prefill.onnx',
  'vieneu_acoustic_cached.onnx',
  'codec_browser_onnx_meta.json',
  'moss_audio_tokenizer_decode_step.onnx',
  'moss_audio_tokenizer_decode_shared.data',
]

test.use({ launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } })

test.describe('hq voice real model', () => {
  test.setTimeout(600000)
  test.skip(!PACK_DIR, 'VIENEU_PACK_DIR is not set (local real-model smoke)')
  test.skip(
    process.env.VITE_TTS_FAKE_VIENEU === '1',
    'the app is built with VITE_TTS_FAKE_VIENEU=1 (stock playwright.config.ts); run with a config that omits it',
  )
  test.skip(
    !!PACK_DIR && !FILE_NAMES.every((n) => existsSync(join(PACK_DIR, n))),
    'VIENEU_PACK_DIR does not hold all 8 pack files',
  )

  test('audiobook.hq.offline real engine smoke: one sentence is synthesised with non-silent audio', async ({ page, context }) => {
    await mockR2(context, { books: [{ id: BOOK_ID, title: TITLE, fixture: 'book-v1.epub' }] })
    // Registered after mockR2: the last route wins, so the real files answer the pack prefix.
    await context.route('https://r2.test/tts/vieneu-v1/**', async (route) => {
      const name = new URL(route.request().url()).pathname.split('/').pop() ?? ''
      if (!FILE_NAMES.includes(name)) return route.fulfill({ status: 404, body: '' })
      const bytes = readFileSync(join(PACK_DIR!, name))
      const total = statSync(join(PACK_DIR!, name)).size
      const common = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Type': 'application/octet-stream',
      }
      const m = /^bytes=(\d*)-(\d*)$/.exec(route.request().headers()['range'] ?? '')
      if (m && (m[1] || m[2])) {
        const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]))
        const end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1
        const part = bytes.subarray(start, end + 1)
        return route.fulfill({ status: 206, headers: { ...common, 'Content-Range': `bytes ${start}-${end}/${total}` }, body: part })
      }
      return route.fulfill({ status: 200, headers: common, body: bytes })
    })
    await page.addInitScript(() => {
      const w = window as unknown as { __peaks: number[] }
      w.__peaks = []
      const proto = AudioBufferSourceNode.prototype
      const start = proto.start
      proto.start = function (...args: Parameters<typeof start>) {
        const b = this.buffer
        if (b) {
          let peak = 0
          const d = b.getChannelData(0)
          for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]))
          w.__peaks.push(peak)
        }
        return start.apply(this, args)
      }
    })

    await page.goto('/?hq-beta=1')
    await page.getByRole('link', { name: 'Cài đặt' }).filter({ visible: true }).click()
    const card = page.getByRole('group', { name: 'Giọng đọc chất lượng cao' })
    await card.getByRole('button', { name: 'Tải ngay' }).click()
    await expect(card.getByText(/Đã sẵn sàng/)).toBeVisible({ timeout: 300000 })

    await page.goto('/')
    await openFromLibrary(page)
    await waitForReady(page)
    await showChrome(page)
    await page.getByRole('button', { name: 'Nghe từ trang này' }).click()
    await expect
      .poll(() => page.evaluate(() => Math.max(0, ...(window as unknown as { __peaks: number[] }).__peaks)), { timeout: 300000 })
      .toBeGreaterThan(0.01)
  })
})
