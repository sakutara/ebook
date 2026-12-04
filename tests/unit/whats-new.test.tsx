import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/preact'
import { WhatsNew, whatsNewOpen, openWhatsNew } from '../../src/ui/WhatsNew'
import { CHANGELOG, APP_VERSION } from '../../src/changelog'

describe('whats-new', () => {
  beforeEach(() => {
    whatsNewOpen.value = false
    vi.spyOn(history, 'back').mockImplementation(() => {})
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    history.replaceState(null, '', '#/')
  })

  it('the running version has an entry and follows MAJOR.minor.patch', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/)
    // x.x.1 bug-fix releases have no entry: the newest entry shares the running MAJOR.minor.
    expect(CHANGELOG[0].version.split('.').slice(0, 2)).toEqual(APP_VERSION.split('.').slice(0, 2))
    expect(CHANGELOG[0].items.length).toBeGreaterThan(0)
  })

  it('opens by itself once for an unseen version, then stays closed', () => {
    localStorage.removeItem('whatsNewSeen')
    const first = render(<WhatsNew />)
    expect(screen.getByRole('dialog', { name: 'Có gì mới' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Đóng' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(localStorage.getItem('whatsNewSeen')).toBe(APP_VERSION)
    first.unmount()
    render(<WhatsNew />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('openWhatsNew shows it on demand for a seen version', async () => {
    render(<WhatsNew />)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => openWhatsNew())
    expect(await screen.findByRole('dialog', { name: 'Có gì mới' })).toBeInTheDocument()
  })
})

describe('whats-new patch releases', () => {
  it('shows only minor/major releases', async () => {
    const { visibleReleases } = await import('../../src/changelog')
    expect(visibleReleases().every((r) => r.version.endsWith('.0'))).toBe(true)
  })
})
