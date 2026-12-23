import { EventEmitter } from 'node:events'
import type { BaseWindow, WebContents } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ openInBrowser: vi.fn() }))
vi.mock('./session', () => ({ openInBrowser: mocks.openInBrowser }))

const { allowSignInWindows, isSignInPage } = await import('./sign-in-window')

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x&display=popup'

type Handler = (details: { url: string }) => {
  action: string
  overrideBrowserWindowOptions?: { show?: boolean; webPreferences?: Record<string, unknown> }
}

class FakeContents extends EventEmitter {
  handler: Handler | null = null
  setWindowOpenHandler(handler: Handler): void {
    this.handler = handler
  }
}

class FakePopup extends EventEmitter {
  webContents = new FakeContents()
  show = vi.fn()
  setTitle = vi.fn()
  removeMenu = vi.fn()
  destroyed = false
  isDestroyed(): boolean {
    return this.destroyed
  }
  destroy(): void {
    this.destroyed = true
    this.emit('closed')
  }
  goTo(url: string): void {
    this.webContents.emit('did-start-navigation', {
      url,
      isMainFrame: true,
      isSameDocument: false
    })
  }
}

function page(): FakeContents {
  const contents = new FakeContents()
  allowSignInWindows(contents as unknown as WebContents, {} as BaseWindow)
  return contents
}

/** The page opens a window at `url`, as Electron reports it. */
function popupAt(url: string): FakePopup {
  const popup = new FakePopup()
  page().emit('did-create-window', popup, { url })
  return popup
}

beforeEach(() => {
  vi.useFakeTimers()
  mocks.openInBrowser.mockClear()
})
afterEach(() => vi.useRealTimers())

describe('isSignInPage', () => {
  it('knows the pages SoundCloud’s buttons open', () => {
    for (const url of [
      GOOGLE,
      'https://accounts.google.com/v3/signin/identifier?x=1',
      'https://www.facebook.com/v19.0/dialog/oauth?client_id=x',
      'https://www.facebook.com/login.php?skip_api_login=1',
      'https://appleid.apple.com/auth/authorize?client_id=x',
      'https://secure.soundcloud.com/web-auth-callback-google'
    ]) {
      expect(isSignInPage(url), url).toBe(true)
    }
  })

  it('refuses everything else, look-alikes and sharing included', () => {
    for (const url of [
      'https://www.facebook.com/sharer/sharer.php?u=x',
      'https://www.facebook.com/loginsomething',
      'https://accounts.google.com.evil.example/',
      'https://evil.example/accounts.google.com',
      'http://accounts.google.com/',
      'https://www.google.com/',
      'javascript:alert(1)',
      'about:blank',
      ''
    ]) {
      expect(isSignInPage(url), url).toBe(false)
    }
  })
})

describe('allowSignInWindows', () => {
  it('makes a blank window hidden, sandboxed and with no preload', () => {
    const answer = page().handler?.({ url: 'about:blank' })
    expect(answer?.action).toBe('allow')
    const options = answer?.overrideBrowserWindowOptions
    expect(options?.show).toBe(false)
    expect(options?.webPreferences).toMatchObject({ sandbox: true, contextIsolation: true })
    expect(options?.webPreferences).not.toHaveProperty('preload')
  })

  it('still sends any other new window to the browser', () => {
    expect(page().handler?.({ url: 'https://example.com/' })).toEqual({ action: 'deny' })
    expect(mocks.openInBrowser).toHaveBeenCalledWith('https://example.com/')
  })

  it('shows the blank window once it goes to a sign-in page, and lets it go on from there', () => {
    const popup = popupAt('about:blank')
    expect(popup.show).not.toHaveBeenCalled()
    popup.goTo(GOOGLE)
    expect(popup.show).toHaveBeenCalledOnce()
    // A company's own sign-in, reached from Google's.
    popup.goTo('https://login.example.com/saml')
    vi.advanceTimersByTime(60_000)
    expect(popup.destroyed).toBe(false)
    expect(mocks.openInBrowser).not.toHaveBeenCalled()
  })

  it('shows a window opened straight at a sign-in page', () => {
    expect(popupAt('https://appleid.apple.com/auth/authorize').show).toHaveBeenCalledOnce()
  })

  it('hands a blank window that goes anywhere else to the browser, never shown', () => {
    const popup = popupAt('about:blank')
    popup.goTo('https://ads.example/')
    expect(mocks.openInBrowser).toHaveBeenCalledWith('https://ads.example/')
    expect(popup.destroyed).toBe(true)
    expect(popup.show).not.toHaveBeenCalled()
  })

  it('closes a blank window that goes nowhere', () => {
    const popup = popupAt('about:blank')
    vi.advanceTimersByTime(15_000)
    expect(popup.destroyed).toBe(true)
  })

  it('says whose page it is in the title, not what the page calls itself', () => {
    const popup = popupAt('about:blank')
    popup.webContents.emit('did-navigate', {}, GOOGLE)
    expect(popup.setTitle).toHaveBeenCalledWith('Sign in: accounts.google.com')
    const event = { preventDefault: vi.fn() }
    popup.emit('page-title-updated', event)
    expect(event.preventDefault).toHaveBeenCalled()
  })

  it('sends the provider’s own links to the browser', () => {
    const popup = popupAt('about:blank')
    expect(popup.webContents.handler?.({ url: 'https://policies.google.com/' })).toEqual({
      action: 'deny'
    })
    expect(mocks.openInBrowser).toHaveBeenCalledWith('https://policies.google.com/')
  })
})
