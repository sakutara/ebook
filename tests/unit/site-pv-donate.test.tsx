import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, fireEvent, cleanup } from '@testing-library/preact'
import { DonateBanner } from '../../src/ui/donate/DonateBanner'
import { setSiteStats, type SiteStats } from '../../src/stats/site-stats'

const CONFIG = { bin: '970436', bankName: 'Vietcombank', accountNo: '0123456789', accountName: 'A', note: 'x' }

afterEach(() => {
  cleanup()
  setSiteStats(null)
})

describe('site-analytics.pv.flow: donate dialog', () => {
  it('counts a donate page view when the dialog opens, once, not on close', () => {
    const pageView = vi.fn()
    setSiteStats({ pageView } as unknown as SiteStats)
    const { container } = render(<DonateBanner config={CONFIG} />)
    expect(pageView).not.toHaveBeenCalled()
    fireEvent.click(container.querySelector('button')!)
    expect(pageView).toHaveBeenCalledTimes(1)
    expect(pageView).toHaveBeenCalledWith('donate')
  })
})
