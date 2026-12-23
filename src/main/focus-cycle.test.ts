import { EventEmitter } from 'node:events'
import { describe, it, expect, vi } from 'vitest'
import { CH } from '@shared/ipc'
import type { PageStatus } from '@shared/page-status'
import { moveFocusFrom } from './focus-cycle'

// Which keys move focus is main/shortcuts.ts's (and its tests'); this is where focus goes.

type FakeView = {
  webContents: EventEmitter & {
    focus: ReturnType<typeof vi.fn>
    send: ReturnType<typeof vi.fn>
  }
}

function makeView(): FakeView {
  const webContents = Object.assign(new EventEmitter(), {
    focus: vi.fn(),
    send: vi.fn(),
    isDestroyed: () => false
  })
  return { webContents }
}

type FakeShell = {
  rail: FakeView
  header: FakeView
  content: FakeView
  embedded: FakeView | null
  status: FakeView | null
  lyrics: FakeView | null
  fx: FakeView | null
  player: FakeView | null
  settings: FakeView | null
  onboarding: FakeView | null
  showcase: FakeView | null
  embeddedShowing: boolean
  pageStatus: PageStatus | null
}

let shell: FakeShell | null = null

function makeShell(parts: Partial<FakeShell> = {}): FakeShell {
  shell = {
    rail: makeView(),
    header: makeView(),
    content: makeView(),
    embedded: null,
    status: null,
    lyrics: null,
    fx: null,
    player: null,
    settings: null,
    onboarding: null,
    showcase: null,
    embeddedShowing: false,
    pageStatus: null,
    ...parts
  }
  return shell
}

/** The focus key pressed in a view (Shift+F6 with `backwards`); answers whether focus moved. */
function press(view: FakeView, backwards = false): boolean {
  return moveFocusFrom(shell as never, view.webContents as never, backwards)
}

/** Which of the views has just been given focus. */
function focused(s: FakeShell): string | null {
  const views = Object.entries(s).filter(
    (entry): entry is [string, FakeView] =>
      typeof entry[1] === 'object' && entry[1] !== null && 'webContents' in entry[1]
  )
  const hit = views.find(([, view]) => view.webContents.focus.mock.calls.length > 0)
  for (const [, view] of views) view.webContents.focus.mockClear()
  return hit?.[0] ?? null
}

describe('moving focus (F6)', () => {
  it('moves from our bar to SoundCloud’s page, the rail and back', () => {
    const s = makeShell()
    expect(press(s.header)).toBe(true)
    expect(focused(s)).toBe('content')
    // The page is only focused: nothing is sent into it.
    expect(s.content.webContents.send).not.toHaveBeenCalled()

    expect(press(s.content)).toBe(true)
    expect(focused(s)).toBe('rail')
    // Our view is told, so its preload puts focus on a control with the ring drawn.
    expect(s.rail.webContents.send).toHaveBeenCalledWith(CH.focusArrived)
    press(s.rail)
    expect(focused(s)).toBe('header')
  })

  it('takes in the lyrics pane and the player buttons when they are there, and Shift goes back', () => {
    const s = makeShell({ lyrics: makeView(), player: makeView() })
    press(s.header)
    expect(focused(s)).toBe('content')
    press(s.content)
    expect(focused(s)).toBe('lyrics')
    press(s.lyrics!)
    expect(focused(s)).toBe('player')
    press(s.player!)
    expect(focused(s)).toBe('rail')

    press(s.header, true)
    expect(focused(s)).toBe('rail')
    press(s.rail, true)
    expect(focused(s)).toBe('player')
  })

  it('goes to the window buttons over SoundCloud’s header while our bar is hidden', () => {
    const s = makeShell({ embedded: makeView(), embeddedShowing: true })
    press(s.rail)
    expect(focused(s)).toBe('embedded')
    press(s.embedded!)
    expect(focused(s)).toBe('content')
  })

  it('keeps to Settings and the bar while Settings is open', () => {
    const s = makeShell({ settings: makeView(), player: makeView() })
    press(s.header)
    expect(focused(s)).toBe('settings')
    press(s.settings!)
    expect(focused(s)).toBe('rail')
  })

  it('keeps to the welcome and the bar while the welcome is open, and Settings wins over it', () => {
    const s = makeShell({ onboarding: makeView(), player: makeView() })
    press(s.header)
    expect(focused(s)).toBe('onboarding')
    press(s.onboarding!)
    expect(focused(s)).toBe('rail')
    s.settings = makeView()
    press(s.header)
    expect(focused(s)).toBe('settings')
  })

  it('goes to the status view when it stands in for the page, and skips what it hides', () => {
    const s = makeShell({
      status: makeView(),
      lyrics: makeView(),
      player: makeView(),
      pageStatus: { kind: 'crashed', reason: 'oom' }
    })
    press(s.header)
    expect(focused(s)).toBe('status')
    press(s.status!)
    expect(focused(s)).toBe('rail')
  })

  it('leaves the full-screen showcase its key: nothing moves from there', () => {
    const s = makeShell({ showcase: makeView() })
    expect(press(s.showcase!)).toBe(false)
    expect(focused(s)).toBeNull()
  })
})
