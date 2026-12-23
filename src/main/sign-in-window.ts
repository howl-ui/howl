import type { BaseWindow, BrowserWindow, WebContents } from 'electron'
import { openInBrowser } from './session'

/**
 * The window SoundCloud's Google, Facebook and Apple buttons sign in through.
 *
 * Measured 2026-12-23: the buttons live in SoundCloud's own sign-in frame, which calls
 * `window.open('about:blank')`, points that window at the provider a moment later, and gets the
 * answer back through `window.opener`. Refusing the blank window, as every other new window is
 * refused, left the button saying "Please enable popup windows and try again".
 *
 * So a blank window is made but kept hidden until it says where it is going. A provider's sign-in
 * page is shown; anything else goes to the real browser, as it always did. The window shares
 * SoundCloud's session (Chromium requires it of a window with an opener), carries no preload of
 * ours, and is given no identity but the one every view has: if a provider refuses it, that is the
 * provider's answer, and nothing here tries to get round it.
 */

/** A blank window that has gone nowhere by now is not a sign-in. */
const BLANK_LIFETIME_MS = 15_000

/** Whether an address is one of the sign-in pages SoundCloud's buttons open. */
export function isSignInPage(rawUrl: string): boolean {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  switch (url.hostname) {
    case 'accounts.google.com':
    case 'appleid.apple.com':
    case 'secure.soundcloud.com':
      return true
    case 'facebook.com':
    case 'www.facebook.com':
    case 'm.facebook.com':
      // Not the rest of Facebook: "Share" belongs in the browser the listener is signed in to.
      return /^\/(v[\d.]+\/)?(dialog\/oauth|login)(\.php|\/|$)/.test(url.pathname)
    default:
      return false
  }
}

function isBlank(url: string): boolean {
  return url === '' || url === 'about:blank'
}

/**
 * Let SoundCloud's page open sign-in windows, over `parent`. Call after
 * `routeNewWindowsToBrowser`, whose handler this one replaces and otherwise repeats.
 */
export function allowSignInWindows(contents: WebContents, parent: BaseWindow): void {
  contents.setWindowOpenHandler(({ url }) => {
    if (!isBlank(url) && !isSignInPage(url)) {
      openInBrowser(url)
      return { action: 'deny' }
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        parent,
        show: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        title: 'Sign in',
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          webSecurity: true
        }
      }
    }
  })
  contents.on('did-create-window', (popup, { url }) => watchSignInWindow(popup, url))
}

function watchSignInWindow(popup: BrowserWindow, firstUrl: string): void {
  let signingIn = false
  const giveUp = setTimeout(() => {
    if (!popup.isDestroyed()) popup.destroy()
  }, BLANK_LIFETIME_MS)

  const decide = (url: string): void => {
    if (signingIn || isBlank(url) || popup.isDestroyed()) return
    clearTimeout(giveUp)
    if (isSignInPage(url)) {
      signingIn = true
      popup.show()
      return
    }
    openInBrowser(url)
    popup.destroy()
  }

  popup.removeMenu()
  // A password is typed here, so the title bar says whose page it is, never the page's own words.
  popup.on('page-title-updated', (event) => event.preventDefault())
  popup.webContents.on('did-navigate', (_event, url) => {
    const host = hostOf(url)
    if (host) popup.setTitle(`Sign in: ${host}`)
  })
  popup.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) decide(details.url)
  })
  // "Privacy Policy", "Help" and the like, from the provider's page.
  popup.webContents.setWindowOpenHandler(({ url }) => {
    openInBrowser(url)
    return { action: 'deny' }
  })
  popup.once('closed', () => clearTimeout(giveUp))
  decide(firstUrl)
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return ''
  }
}
