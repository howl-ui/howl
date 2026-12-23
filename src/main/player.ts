import type { WebContents } from 'electron'
import { readPlayerNow } from '@shared/listening'
import type { PlayerNow } from '@shared/listening'
import { isDev } from './env'

/**
 * SoundCloud's own player, reached from outside its page (CLAUDE.md §24), for the things that
 * nothing else can do: its speed (main/speed.ts), jumping back to A in a loop (main/loop.ts) and
 * moving along the song from the pill (`seekPlayer`).
 *
 * HOW. SoundCloud's media element is not in its document, so nothing that reads the page can find
 * it. Chromium's debugger can: `Runtime.queryObjects` lists every object made from
 * `HTMLMediaElement`, wherever the page keeps it, and one call runs a function of ours on that list.
 * Nothing is written into the page, and no script or listener stays behind.
 *
 * ONE LOOK PER PAGE. That query empties the page's memory of garbage first, several times over, and
 * the page stands still for it: 21 ms on an empty page, but 1 to 3 s on SoundCloud's (measured
 * 2026-12-23). Done again whenever a song started, as it once was, a press on pause soon after
 * waited all that time. SoundCloud makes its players as the page loads and goes on using them, so
 * the list is kept, and made again only while something plays that is not on it.
 *
 * WHEN. Only when one of them is used: a listener who uses none has a page nobody touched.
 */

/**
 * How long the debugger stays attached after the last call, unless it is held: letting go loses the
 * list, and the next call has to search again.
 */
const LET_GO_MS = 10 * 60_000
/** A song that started this long ago is on the player it will stay on. */
const SETTLED_MS = 1_000
const GROUP = 'player'
const FIND = 'HTMLMediaElement.prototype'

let target: WebContents | null = null
/** The debugger's handle on the list of elements, while it is attached and the list is fresh. */
let elements: string | null = null
let attached = false
/** Whether speed needs the list for as long as this page is open. */
let held = false
let letGoTimer: ReturnType<typeof setTimeout> | null = null
/** When something last started playing, until the list is known to hold it; then null. */
let startedAt: number | null = null
/** How many players are playing, as Electron tells it. */
let playing = 0
/** One call at a time, so none can pull the list from under another. */
let queue: Promise<unknown> = Promise.resolve()

/** A window exists: its SoundCloud view is where the player is. */
export function attachPlayer(contents: WebContents): void {
  target = contents
  // A new document has a new player, and the old handles mean nothing.
  const forget = (): void => {
    letGoOfPlayer()
    startedAt = null
    playing = 0
  }
  contents.on('did-navigate', forget)
  contents.on('render-process-gone', forget)
  contents.on('media-started-playing', () => {
    playing++
    startedAt = Date.now()
  })
  contents.on('media-paused', () => {
    playing = Math.max(0, playing - 1)
    // Nothing plays, so nothing playing is unknown: a quick play and pause must not search.
    if (playing === 0) startedAt = null
  })
  contents.debugger.on('detach', () => {
    attached = false
    elements = null
  })
}

export function detachPlayer(): void {
  if (letGoTimer) clearTimeout(letGoTimer)
  letGoTimer = null
  target = null
  attached = false
  elements = null
  held = false
  startedAt = null
  playing = 0
}

/** Keep hold of the player between calls, or let it go once it has not been used for a while. */
export function holdPlayer(on: boolean): void {
  if (on === held) return
  held = on
  letGoLater()
}

function letGoLater(): void {
  if (letGoTimer) clearTimeout(letGoTimer)
  letGoTimer = held || !attached ? null : setTimeout(letGoOfPlayer, LET_GO_MS)
}

/**
 * Run `fn` (source of a function whose `this` is the list of media elements) in the page and
 * answer what it returned. Null when there is no page to ask; rejects when the page cannot be
 * reached, which a page load in the middle of it also is.
 *
 * The list holds the class's own prototype as well, which refuses to be read or set: `fn` guards
 * each element with a try.
 */
export function callPlayer(fn: string, args: readonly (number | boolean)[]): Promise<unknown> {
  const call = queue.then(() => callNow(fn, args))
  queue = call.catch(() => undefined)
  return call
}

/**
 * The player SoundCloud is using: the one that plays, else the one furthest from its start. `to` is
 * where to put it, or below 0 to only ask.
 */
const ASK = `function (to) {
  let best = null
  for (const media of this) {
    try {
      const further = media.currentTime > (best ? best.currentTime : -1)
      if (!best || (best.paused && (!media.paused || further))) best = media
    } catch {}
  }
  if (!best) return null
  if (to >= 0) best.currentTime = to
  return { time: best.currentTime, rate: best.playbackRate, paused: best.paused }
}`

/** Where the player is, once it was put at `to` seconds; below 0 only asks. Null if unreachable. */
export async function askPlayer(to: number): Promise<PlayerNow | null> {
  try {
    return readPlayerNow(await callPlayer(ASK, [to]))
  } catch (error) {
    if (isDev) console.warn('[player] could not reach the player:', error)
    return null
  }
}

/** Move along the song: the pill's line. */
export async function seekPlayer(to: number): Promise<void> {
  await askPlayer(to)
}

/** Whether one of the elements on the list is playing. */
const ANY_PLAYING = `function () {
  for (const media of this) {
    try {
      if (!media.paused) return true
    } catch {}
  }
  return false
}`

async function callNow(fn: string, args: readonly (number | boolean)[]): Promise<unknown> {
  const contents = target
  if (!contents || contents.isDestroyed()) return null
  try {
    const { debugger: page } = contents
    if (!attached) {
      page.attach('1.3')
      attached = true
    }
    // Something started since the last look. If nothing we know is playing, it is a new element.
    if (elements && startedAt !== null) {
      if ((await callOn(page, elements, ANY_PLAYING, [])) !== true) elements = null
      // Not at once: for a moment the last song may still be playing, on another player.
      else if (Date.now() - startedAt > SETTLED_MS) startedAt = null
    }
    if (!elements) {
      startedAt = null
      // The last list is not needed any more, and would keep an old player alive.
      await page.sendCommand('Runtime.releaseObjectGroup', { objectGroup: GROUP })
      const prototype = (await page.sendCommand('Runtime.evaluate', {
        expression: FIND,
        objectGroup: GROUP
      })) as { result: { objectId: string } }
      const found = (await page.sendCommand('Runtime.queryObjects', {
        prototypeObjectId: prototype.result.objectId,
        objectGroup: GROUP
      })) as { objects: { objectId: string } }
      elements = found.objects.objectId
    }
    const answer = await callOn(page, elements, fn, args)
    // The page went away while we were asking; whatever comes next starts over.
    if (target !== contents) return null
    letGoLater()
    return answer ?? null
  } catch (error) {
    letGoOfPlayer()
    throw error
  }
}

async function callOn(
  page: Electron.Debugger,
  objectId: string,
  fn: string,
  args: readonly (number | boolean)[]
): Promise<unknown> {
  const answer = (await page.sendCommand('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: fn,
    arguments: args.map((value) => ({ value })),
    returnByValue: true
  })) as { result: { value?: unknown } }
  return answer.result.value
}

/** Detaching also drops every handle the debugger held. */
export function letGoOfPlayer(): void {
  if (letGoTimer) clearTimeout(letGoTimer)
  letGoTimer = null
  elements = null
  if (!attached) return
  attached = false
  try {
    if (target && !target.isDestroyed()) target.debugger.detach()
  } catch {
    // Already detached, by a crash or a closing window.
  }
}
