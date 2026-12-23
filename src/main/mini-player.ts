import { join } from 'node:path'
import { app, BaseWindow, nativeImage, screen, WebContentsView } from 'electron'
import type { WebContents } from 'electron'
import type { Identity } from '@shared/identity'
import { CH } from '@shared/ipc'
import type { LyricsState } from '@shared/lyrics'
import {
  MINI_SIZE,
  PILL_LYRICS_WIDTH,
  PILL_SIZE,
  pillAt,
  pillHome,
  placeMini,
  placePill
} from '@shared/mini-player'
import type { NowPlaying } from '@shared/now-playing'
import { themeChromeView } from './chrome-theme'
import { isDev } from './env'
import { readRecord, writeJson } from './json-file'
import { getLyricsState, onLyricsChange, setLyricsWanted } from './lyrics'
import { getNowPlaying, onNowPlayingChange } from './now-playing'
import type { PlaybackAction } from './playback'
import { hardenSession, routeNewWindowsToBrowser } from './session'
import { enableDevToolsShortcut, rendererUrl } from './window'

/**
 * What shows of Howl while its window is minimized (CLAUDE.md §26): the mini player and the pill,
 * small windows of their own that stay on top, and the window's button in the taskbar, whose hover
 * card names the song and has previous, play and next under it.
 *
 * Both small windows come once a song is playing while the window is minimized, stay if it is then
 * paused, and go when the window comes back. Closing one keeps that one away until the next time.
 * The pill also comes while another window hides Howl's whole window ("Pill when Howl is covered").
 */

type Controls = {
  press: (action: PlaybackAction) => void
  /** Whether playback control works here (main/playback.ts). */
  ready: () => boolean
}

let main: BaseWindow | null = null
let identity: Identity | null = null
let controls: Controls | null = null
let withLyrics = false

/** One of the small windows. `due`: ours is minimized and the user has not closed this one since. */
type Floating = {
  readonly entry: 'mini' | 'pill'
  readonly title: string
  size: { readonly width: number; readonly height: number }
  readonly place: typeof placeMini
  wanted: boolean
  due: boolean
  open: { window: BaseWindow; view: WebContentsView } | null
  /** Where the pill stands at its own width, since it can be wider; null for the mini player. */
  home: { x: number; y: number } | null
  saving: NodeJS.Timeout | null
}

const mini: Floating = {
  entry: 'mini',
  title: 'Howl mini player',
  size: MINI_SIZE,
  place: placeMini,
  wanted: false,
  due: false,
  open: null,
  home: null,
  saving: null
}
const pill: Floating = {
  ...mini,
  entry: 'pill',
  title: 'Howl pill',
  size: PILL_SIZE,
  place: placePill
}
const both = [mini, pill]

/** Alt+Tab passes over windows; only one that stays over Howl brings the pill. */
const COVERED_AFTER_MS = 700
let whenCovered = false
let covered = false
let coverTimer: NodeJS.Timeout | null = null
/** The pill was offered since Howl was last seen, so closing it holds if Howl is then minimized. */
let offered = false

/** What the taskbar button shows now, so a clock tick does not set it again. */
let shown = ''

/** Where each was last put. */
function file(of: Floating): string {
  return join(app.getPath('userData'), of === mini ? 'mini-player.json' : 'mini-pill.json')
}

const picture = (name: string): string =>
  join(import.meta.dirname, '../../resources/art', `${name}.png`)

/** Follow this window. One at a time: a new one replaces it. */
export function attachMiniPlayer(window: BaseWindow, id: Identity, how: Controls): void {
  main = window
  identity = id
  controls = how
  shown = ''
  window.on('minimize', () => {
    mini.due = true
    offerPill()
    sync()
  })
  const back = (): void => {
    mini.due = false
    takePillBack()
    sync()
  }
  window.on('restore', back)
  window.on('show', back)
  window.once('closed', () => {
    main = null
    back()
  })
  showInTaskbar(getNowPlaying())
}

/** Once, at startup. */
export function startMiniPlayer(): void {
  onNowPlayingChange((track) => {
    showInTaskbar(track)
    // Only to open it: a page that loads again has no track for a moment, and it should not blink.
    if (track) sync()
  })
  onLyricsChange(() => fitPill())
}

function offerPill(): void {
  if (!offered) pill.due = true
  offered = true
}

function takePillBack(): void {
  pill.due = false
  offered = false
}

/**
 * Howl's own pages were hidden or shown again. Windows hides them when the window is minimized, put
 * in the tray or wholly behind another one, and only the last is asked about here.
 */
export function noteCovered(hidden: boolean): void {
  if (coverTimer) clearTimeout(coverTimer)
  coverTimer = null
  if (hidden) {
    coverTimer = setTimeout(() => {
      coverTimer = null
      if (!main || main.isDestroyed() || !main.isVisible() || main.isMinimized()) return
      covered = true
      if (whenCovered) offerPill()
      sync()
    }, COVERED_AFTER_MS)
    return
  }
  if (!covered) return
  covered = false
  if (main && !main.isDestroyed() && main.isMinimized()) return
  takePillBack()
  sync()
}

/** The settings for the mini player and the pill. */
export function setMiniPlayer(wanted: {
  mini: boolean
  pill: boolean
  lyrics: boolean
  whenCovered: boolean
}): void {
  mini.wanted = wanted.mini
  pill.wanted = wanted.pill
  whenCovered = wanted.whenCovered
  const { lyrics } = wanted
  const switched = withLyrics !== lyrics
  withLyrics = lyrics
  sync()
  fitPill()
  if (!switched) return
  // The ones already open would keep the line they show, or not learn there is one.
  const state: LyricsState = lyrics ? getLyricsState() : { state: 'idle' }
  for (const each of both) contentsOf(each)?.send(CH.lyricsChanged, state)
}

/** Whether the song playing has timed lyrics to show, or null while that is being looked up. */
function hasLines(): boolean | null {
  if (!withLyrics) return false
  const state = getLyricsState()
  if (state.state === 'loading') return null
  // For a moment after a skip, or after a while with nothing asking, it is still another song's.
  const now = getNowPlaying()
  return (
    state.state === 'synced' &&
    state.track.title === now?.title &&
    state.track.artist === now.artist
  )
}

/** The pill is wider while there are lyrics to show. It waits for a look-up, or every skip would
 *  shrink it for a moment. */
function fitPill(): void {
  const lines = hasLines()
  if (lines === null) return
  const width = lines ? PILL_LYRICS_WIDTH : PILL_SIZE.width
  if (width === pill.size.width) return
  const before = pill.size.width
  pill.size = { ...PILL_SIZE, width }
  if (!pill.open || pill.open.window.isDestroyed()) return
  const { window, view } = pill.open
  // From its own place, not from where being wide pushed it: at an edge of the screen, the two
  // differ, and it would walk away from the edge.
  const home = pill.home ?? pillHome(window.getBounds(), before)
  pill.home = home
  window.setBounds(pillAt(home, width, screen.getDisplayMatching(window.getBounds()).workArea))
  view.setBounds({ x: 0, y: 0, ...pill.size })
}

function contentsOf({ open }: Floating): WebContents | null {
  return open && !open.view.webContents.isDestroyed() ? open.view.webContents : null
}

export function miniContents(): WebContents | null {
  return contentsOf(mini)
}

export function pillContents(): WebContents | null {
  return contentsOf(pill)
}

/** Whether this is one of the two small windows' own page. */
export function isMiniView(sender: WebContents): boolean {
  return both.some((each) => contentsOf(each) === sender)
}

/** The small windows that are open, while they are to show lyrics. */
export function miniLyricsContents(): WebContents[] {
  return withLyrics ? both.flatMap((each) => contentsOf(each) ?? []) : []
}

/** Its close button: that one of the two goes, and the other stays. */
export function dismissMiniPlayer(sender: WebContents): void {
  for (const each of both) if (contentsOf(each) === sender) each.due = false
  sync()
}

/** Dragged: the view tells how far, since a drag region would keep the pointer from it. */
export function moveMiniPlayer(sender: WebContents, x: number, y: number): void {
  const moved = both.find((each) => contentsOf(each) === sender)
  if (!moved?.open) return
  const { window } = moved.open
  const at = window.getBounds()
  // The size again each time: moving alone lets it grow on a screen scaled to 125% or 150%.
  const to = { x: at.x + x, y: at.y + y }
  window.setBounds({ ...to, ...moved.size })
  if (moved === pill) pill.home = pillHome(to, pill.size.width)
  if (moved.saving) clearTimeout(moved.saving)
  moved.saving = setTimeout(() => remember(moved), 400)
}

function remember(of: Floating): void {
  of.saving = null
  if (!of.open || of.open.window.isDestroyed()) return
  const { x, y } = of.home ?? of.open.window.getBounds()
  try {
    writeJson(file(of), { x, y })
  } catch (error) {
    console.warn(`[${of.entry}] could not remember where it is:`, (error as Error).message)
  }
}

function sync(): void {
  const playing = getNowPlaying()?.playing === true
  for (const each of both) {
    const show = each.wanted && each.due && main !== null && (each.open !== null || playing)
    if (show && !each.open) open(each)
    else if (!show && each.open) close(each)
  }
  askForLyrics()
}

function askForLyrics(): void {
  setLyricsWanted('mini', withLyrics && both.some((each) => each.open !== null))
}

function open(floating: Floating): void {
  if (!identity) return
  // Where the user last put it, or its own place on the screen Howl is on.
  const { x, y } = readRecord(file(floating))
  const home = main && !main.isDestroyed() ? main.getNormalBounds() : null
  const screens = screen.getAllDisplays().map((display) => display.workArea)
  const near = home ? screen.getDisplayMatching(home) : screen.getPrimaryDisplay()
  let box = floating.place(x, y, screens, near.workArea)
  if (floating === pill) {
    pill.size = { ...PILL_SIZE, width: hasLines() ? PILL_LYRICS_WIDTH : PILL_SIZE.width }
    pill.home = { x: box.x, y: box.y }
    box = pillAt(box, pill.size.width, screen.getDisplayMatching(box).workArea)
  }
  const window = new BaseWindow({
    ...box,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: floating.title
  })
  const view = new WebContentsView({
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/chrome.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: isDev
    }
  })
  hardenSession(view.webContents.session, identity)
  routeNewWindowsToBrowser(view.webContents)
  view.setBackgroundColor('#00000000')
  view.setBounds({ x: 0, y: 0, ...floating.size })
  window.contentView.addChildView(view)
  themeChromeView(view, floating.entry)
  if (isDev) enableDevToolsShortcut(view)

  floating.open = { window, view }
  window.once('closed', () => {
    if (!view.webContents.isDestroyed()) view.webContents.close()
    if (floating.open?.window === window) floating.open = null
    askForLyrics()
  })
  // Without taking the keyboard from whatever the user minimized Howl to get to.
  view.webContents.once('did-finish-load', () => {
    if (!window.isDestroyed()) window.showInactive()
  })
  void view.webContents.loadURL(rendererUrl(floating.entry))
}

function close(floating: Floating): void {
  const window = floating.open?.window
  if (floating.saving) {
    clearTimeout(floating.saving)
    remember(floating)
  }
  floating.open = null
  if (window && !window.isDestroyed()) window.close()
}

/** The button in the taskbar: its name is the song's, and Windows puts these under its picture. */
function showInTaskbar(track: NowPlaying | null): void {
  if (!main || main.isDestroyed()) return
  const next = track ? JSON.stringify([track.title, track.artist, track.playing]) : 'none'
  if (next === shown) return
  shown = next
  main.setTitle(
    track ? `${[track.title, track.artist].filter(Boolean).join(' · ')} – Howl` : 'Howl'
  )
  if (process.platform !== 'win32') return
  const flags = track && controls?.ready() ? [] : ['disabled' as const]
  const button = (tooltip: string, name: string, action: PlaybackAction) => ({
    tooltip,
    flags,
    icon: nativeImage.createFromPath(picture(`taskbar-${name}`)),
    click: () => controls?.press(action)
  })
  main.setThumbarButtons([
    button('Previous track', 'previous', 'previous'),
    track?.playing
      ? button('Pause', 'pause', 'playPause')
      : button('Play', 'play', 'playPause'),
    button('Next track', 'next', 'next')
  ])
}
