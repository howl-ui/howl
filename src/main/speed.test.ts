import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * Speed's rules: the page is not touched until a speed is asked for, always ends on the newest
 * speed, and is put back and let go at 1x. The debugger is a fake; that it reaches SoundCloud's
 * kind of player was measured in this Electron.
 */

vi.mock('./env', () => ({ isDev: false }))

class FakeDebugger extends EventEmitter {
  attach = vi.fn()
  detach = vi.fn()
  players = 1
  /** Whether a player on the list is the one playing. */
  playing = true
  rates: [number, boolean][] = []
  queries = 0
  fail = false
  sendCommand = vi.fn(
    (method: string, params: { arguments?: { value: unknown }[] }): Promise<unknown> => {
      if (this.fail) return Promise.reject(new Error('gone'))
      if (method === 'Runtime.evaluate') return Promise.resolve({ result: { objectId: 'p' } })
      if (method === 'Runtime.queryObjects') {
        this.queries += 1
        return Promise.resolve({ objects: { objectId: `list-${this.queries}` } })
      }
      if (method === 'Runtime.callFunctionOn') {
        const [rate, keep] = params.arguments ?? []
        if (!rate) return Promise.resolve({ result: { value: this.playing } })
        this.rates.push([rate?.value as number, keep?.value as boolean])
        return Promise.resolve({ result: { value: this.players } })
      }
      return Promise.resolve({})
    }
  )
}

class FakeContents extends EventEmitter {
  debugger = new FakeDebugger()
  isDestroyed = () => false
}

async function load() {
  vi.resetModules()
  const speed = await import('./speed')
  const contents = new FakeContents()
  speed.attachSpeed(contents as unknown as Electron.WebContents)
  return { ...speed, contents, page: contents.debugger }
}

const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('playback speed', () => {
  it('never touches the page while the speed is normal and always was', async () => {
    const { contents, page, setSpeed, lookAgain } = await load()
    setSpeed({ rate: 1, keepPitch: true })
    contents.emit('media-started-playing')
    contents.emit('did-navigate')
    lookAgain()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(page.attach).not.toHaveBeenCalled()
  })

  it('sets the speed, and keeps hold of the player for as long as it is not normal', async () => {
    const { page, setSpeed, getSpeedStatus } = await load()
    setSpeed({ rate: 1.25, keepPitch: false })
    await settle()
    expect(page.rates).toEqual([[1.25, false]])
    expect(getSpeedStatus()).toBe('on')
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(page.detach).not.toHaveBeenCalled()
  })

  it('ends on the newest speed of a dragged slider, looking for the player once', async () => {
    const { page, setSpeed } = await load()
    for (const rate of [1.1, 1.2, 1.3, 1.4]) setSpeed({ rate, keepPitch: true })
    await settle()
    setSpeed({ rate: 1.5, keepPitch: true })
    await settle()
    expect(page.rates.at(-1)).toEqual([1.5, true])
    expect(page.rates.length).toBeLessThan(5)
    expect(page.queries).toBe(1)
  })

  // Each search stops SoundCloud's page for most of a second.
  it('does not search again when a player it knows starts, however often', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    for (let press = 0; press < 5; press++) {
      contents.emit('media-started-playing')
      await vi.advanceTimersByTimeAsync(2_000)
    }
    expect(page.queries).toBe(1)
    expect(page.rates.every(([rate]) => rate === 0.8)).toBe(true)
  })

  it('searches once when what started is not a player it knows', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    page.playing = false
    contents.emit('media-started-playing')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(page.queries).toBe(2)
  })

  it('still finds a new player that started while the last one was ending', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    contents.emit('media-started-playing')
    await settle()
    page.playing = false
    await vi.advanceTimersByTimeAsync(2_000)
    expect(page.queries).toBe(2)
  })

  it('does not search for a paused song once it knew the player it was on', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    contents.emit('media-started-playing')
    await vi.advanceTimersByTimeAsync(2_000)
    page.playing = false
    setSpeed({ rate: 0.9, keepPitch: true })
    await settle()
    expect(page.queries).toBe(1)
  })

  it('does not search when play is followed at once by pause', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    contents.emit('media-started-playing')
    await vi.advanceTimersByTimeAsync(100)
    page.playing = false
    contents.emit('media-paused')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(page.queries).toBe(1)
  })

  it('goes on looking for a new player when the last song stops after it started', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    contents.emit('media-started-playing')
    await vi.advanceTimersByTimeAsync(5_000)
    contents.emit('media-started-playing')
    await vi.advanceTimersByTimeAsync(100)
    page.playing = false
    contents.emit('media-paused')
    await vi.advanceTimersByTimeAsync(5_000)
    expect(page.queries).toBe(2)
  })

  it('finds the player as a page loads, before anything is pressed', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    contents.emit('did-navigate')
    contents.emit('did-finish-load')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(page.queries).toBe(2)
    contents.emit('media-started-playing')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(page.queries).toBe(2)
  })

  it('waits for a player when there is none yet', async () => {
    const { contents, page, setSpeed, getSpeedStatus } = await load()
    page.players = 0
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    expect(getSpeedStatus()).toBe('waiting')
    page.players = 1
    page.playing = false
    contents.emit('media-started-playing')
    await settle()
    expect(getSpeedStatus()).toBe('on')
  })

  it('puts the player back at 1x, then leaves it alone and lets go in a while', async () => {
    const { page, setSpeed, getSpeedStatus, lookAgain } = await load()
    setSpeed({ rate: 0.8, keepPitch: false })
    await settle()
    setSpeed({ rate: 1, keepPitch: true })
    await settle()
    expect(page.rates.at(-1)).toEqual([1, true])
    expect(getSpeedStatus()).toBe('off')
    const asked = page.sendCommand.mock.calls.length
    lookAgain()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(page.sendCommand.mock.calls.length).toBe(asked)
    expect(page.detach).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(page.detach).toHaveBeenCalledOnce()
  })

  it('has nothing to put back in a new document', async () => {
    const { contents, page, setSpeed } = await load()
    setSpeed({ rate: 0.8, keepPitch: true })
    await settle()
    contents.emit('did-navigate')
    const asked = page.sendCommand.mock.calls.length
    setSpeed({ rate: 1, keepPitch: true })
    await settle()
    expect(page.sendCommand.mock.calls.length).toBe(asked)
  })

  it('says it failed, lets go, and works again on the next try', async () => {
    const { page, setSpeed, getSpeedStatus } = await load()
    page.fail = true
    setSpeed({ rate: 1.5, keepPitch: true })
    await settle()
    expect(getSpeedStatus()).toBe('failed')
    expect(page.detach).toHaveBeenCalledOnce()
    page.fail = false
    setSpeed({ rate: 1.6, keepPitch: true })
    await settle()
    expect(getSpeedStatus()).toBe('on')
  })
})
