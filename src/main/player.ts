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
 * Nothing is written into the page, no script or listener stays behind, and the debugger is let go
 * again a few seconds after the last call.
 *
 * WHEN. Only when one of them is used: a listener who uses none has a page nobody touched.
 *
 * Measured in this Electron (2026-12-22), with an element that was never in the document and
 * DevTools disabled: a query took 21 ms.
 */

/** How long the debugger stays attached after the last call, for a slider being dragged. */
const LET_GO_MS = 3_000
const GROUP = 'player'
const FIND = 'HTMLMediaElement.prototype'

let target: WebContents | null = null
/** The debugger's handle on the list of elements, while it is attached and the list is fresh. */
let elements: string | null = null
let attached = false
let letGoTimer: ReturnType<typeof setTimeout> | null = null
/** One call at a time, so none can pull the list from under another. */
let queue: Promise<unknown> = Promise.resolve()

/** A window exists: its SoundCloud view is where the player is. */
export function attachPlayer(contents: WebContents): void {
  target = contents
  // A new document has a new player, and the old handles mean nothing.
  contents.on('did-navigate', letGoOfPlayer)
  contents.on('render-process-gone', letGoOfPlayer)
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
}

/** Something started playing: there may be a new element, so the next call looks again. */
export function forgetElements(): void {
  elements = null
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
  // A song may have started since the last look, on a player of its own.
  forgetElements()
  await askPlayer(to)
}

async function callNow(fn: string, args: readonly (number | boolean)[]): Promise<unknown> {
  const contents = target
  if (!contents || contents.isDestroyed()) return null
  try {
    const { debugger: page } = contents
    if (!attached) {
      page.attach('1.3')
      attached = true
    }
    if (!elements) {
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
    const answer = (await page.sendCommand('Runtime.callFunctionOn', {
      objectId: elements,
      functionDeclaration: fn,
      arguments: args.map((value) => ({ value })),
      returnByValue: true
    })) as { result: { value?: unknown } }
    // The page went away while we were asking; whatever comes next starts over.
    if (target !== contents) return null
    if (letGoTimer) clearTimeout(letGoTimer)
    letGoTimer = setTimeout(letGoOfPlayer, LET_GO_MS)
    return answer.result.value ?? null
  } catch (error) {
    letGoOfPlayer()
    throw error
  }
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
