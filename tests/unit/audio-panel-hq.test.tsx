import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/preact'
import { AppDB } from '../../src/db/db'
import type { HqController, HqSnapshot } from '../../src/tts/hq-controller'

let snap: HqSnapshot = { kind: 'offer', metered: false }
const ctl = {
  subscribe: () => () => {},
  getSnapshot: () => snap,
  init: vi.fn(async () => {}),
  accept: vi.fn(),
  cancel: vi.fn(),
  later: vi.fn(),
  retry: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  destroy: vi.fn(),
} satisfies HqController

vi.mock('../../src/tts/hq-instance', () => ({ getHqController: () => ctl, onMetered: () => false }))

import { AudioPanel } from '../../src/ui/audio/AudioPanel'
import { AudioSheet } from '../../src/ui/reader/AudioSheet'

let db: AppDB
beforeEach(() => {
  db = new AppDB(`audiohq-${crypto.randomUUID()}`)
  snap = { kind: 'offer', metered: false }
})
afterEach(() => {
  cleanup()
  db.close()
})

describe('audio panel high-quality section', () => {
  it('audiobook.hq.offer: Settings panel shows the section with the card', () => {
    render(<AudioPanel db={db} />)
    expect(screen.getByRole('heading', { name: /Giọng chất lượng cao/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Tải/ })).toBeTruthy()
    expect(ctl.init).toHaveBeenCalled()
  })

  it('audiobook.manage.layout.narrow: the reader sheet shows the same section', () => {
    render(<AudioSheet db={db} onPreview={() => {}} onClose={() => {}} />)
    expect(screen.getByRole('heading', { name: /Giọng chất lượng cao/ })).toBeTruthy()
  })

  it('audiobook.manage.layout.wide: section is hidden when the rollout says so', () => {
    snap = { kind: 'hidden', metered: false }
    render(<AudioPanel db={db} />)
    expect(screen.queryByRole('heading', { name: /Giọng chất lượng cao/ })).toBeNull()
    expect(screen.getByRole('heading', { name: /Giọng đọc/ })).toBeTruthy()
  })
})
