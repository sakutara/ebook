import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/preact'
import type { ComponentType } from 'preact'
import { isFacebookBrowser } from '../../src/domain/in-app-browser'
import { App, type Pages } from '../../src/app'
import { route } from '../../src/router'
import { BookSheet } from '../../src/ui/library/BookSheet'
import type { CardModel } from '../../src/ui/library/library-model'

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
const FB = `${ANDROID} [FB_IAB/FB4A;FBAV/440.0.0.0;]`
const MESSAGE = /Facebook không hỗ trợ đọc và tải truyện/

const card = {
  book: { id: 'a', title: 'Truyện A', normTitle: 'truyen a', author: '', size: 1000, description: '' },
  cached: false,
  stale: false,
  localOnly: false,
} as unknown as CardModel

const noop = () => {}
const sheet = () => (
  <BookSheet card={card} online onRead={noop} onDownload={noop} onRemoveSaved={noop} onShare={noop} onClose={noop} />
)
const pages: Pages = {
  library: (() => <div>lib</div>) as ComponentType,
  reader: (() => <div data-testid="reader" />) as ComponentType<{ id: string }>,
  settings: (() => <div />) as ComponentType,
  request: (() => <div />) as ComponentType,
}
const useAgent = (ua: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  route.value = { name: 'library' }
})

describe('facebook in-app browser', () => {
  it('detects the Facebook and Messenger browsers on both platforms', () => {
    expect(isFacebookBrowser(FB)).toBe(true)
    expect(isFacebookBrowser(`${IOS} [FBAN/FBIOS;FBAV/440.0;]`)).toBe(true)
    expect(isFacebookBrowser(`${IOS} [FBAN/MessengerForiOS;FBAV/440.0;]`)).toBe(true)
    expect(isFacebookBrowser(`${ANDROID} [FB_IAB/Orca-Android;FBAV/440.0;]`)).toBe(true)
    expect(isFacebookBrowser(`${IOS} Version/17.0 Safari/604.1`)).toBe(false)
    expect(isFacebookBrowser(ANDROID)).toBe(false)
  })

  it('book popup in Facebook: shows the error and blocks read and download', () => {
    useAgent(FB)
    render(sheet())
    expect(screen.getByRole('alert').textContent).toMatch(MESSAGE)
    expect(button('Đọc truyện').disabled).toBe(true)
    expect(button('Tải tệp EPUB về máy').disabled).toBe(true)
    expect(button('Chia sẻ truyện').disabled).toBe(false)
  })

  it('book popup in a normal browser: no error, actions work', () => {
    useAgent(ANDROID)
    render(sheet())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(button('Đọc truyện').disabled).toBe(false)
    expect(button('Tải tệp EPUB về máy').disabled).toBe(false)
  })

  it('reader link in Facebook: shows the error instead of the reader', () => {
    useAgent(FB)
    route.value = { name: 'read', id: 'a' }
    render(<App pages={pages} />)
    expect(screen.queryByTestId('reader')).toBeNull()
    expect(screen.getByRole('alert').textContent).toMatch(MESSAGE)
    expect(screen.getByRole('link', { name: 'Về tủ truyện' }).getAttribute('href')).toBe('#/')
  })
})
