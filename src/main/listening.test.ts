import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { NowPlaying } from '@shared/now-playing'

/*
 * main/loop.ts and main/sleep-timer.ts, against a player whose clock runs with the fake timers. That
 * the real one can be reached and moved was seen in this Electron (CLAUDE.md §24).
 */

type Mocks = {
  player: { time: number; rate: number; paused: boolean; at: number; fail: boolean }
  asked: number
  jumps: number[]
  playing: NowPlaying | null
  listeners: ((track: NowPlaying | null) => void)[]
  volume: { level: number; muted: boolean } | null
  levels: number[]
  press: ReturnType<typeof vi.fn>
  quit: (() => void) | null
}

const mocks: Mocks = vi.hoisted(() => ({
  player: { time: 0, rate: 1, paused: false, at: 0, fail: false },
  asked: 0,
  jumps: [] as number[],
  playing: null,
  listeners: [] as ((track: unknown) => void)[],
  volume: { level: 0.8, muted: false },
  levels: [] as number[],
  press: vi.fn(),
  quit: null as (() => void) | null
}))

vi.mock('electron', () => ({
  app: { on: (_event: string, listener: () => void) => (mocks.quit = listener) }
}))
vi.mock('./env', () => ({ isDev: false }))
vi.mock('./now-playing', () => ({
  getNowPlaying: () => mocks.playing,
  onNowPlayingChange: (listener: (track: NowPlaying | null) => void) =>
    mocks.listeners.push(listener)
}))
vi.mock('./player', () => ({
  forgetElements: vi.fn(),
  askPlayer: (to: number) => {
    const { player } = mocks
    if (player.fail) return Promise.resolve(null)
    mocks.asked++
    if (!player.paused) player.time += ((Date.now() - player.at) / 1000) * player.rate
    player.at = Date.now()
    if (to >= 0) {
      mocks.jumps.push(player.time)
      player.time = to
    }
    return Promise.resolve({ time: player.time, rate: player.rate, paused: player.paused })
  }
}))
vi.mock('./playback', () => ({
  getVolume: () => Promise.resolve(mocks.volume),
  setVolume: (level: number) => {
    mocks.levels.push(level)
    return Promise.resolve(null)
  },
  pressPlayback: mocks.press
}))

const track = (change: Partial<NowPlaying> = {}): NowPlaying => ({
  title: 'T',
  artist: 'A',
  url: 'u',
  artwork: '',
  elapsed: 0,
  duration: 100,
  playing: true,
  liked: false,
  ...change
})
const say = (next: NowPlaying | null): void => {
  mocks.playing = next
  for (const listener of mocks.listeners) listener(next)
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers({ now: 0 })
  mocks.player = { time: 0, rate: 1, paused: false, at: 0, fail: false }
  mocks.asked = 0
  mocks.jumps = []
  mocks.listeners = []
  mocks.playing = track()
  mocks.volume = { level: 0.8, muted: false }
  mocks.levels = []
  mocks.press.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the A–B loop', () => {
  async function looping() {
    const loop = await import('./loop')
    loop.startLoop()
    await pass(2_000)
    await loop.setLoopMark('a')
    await pass(4_000)
    await loop.setLoopMark('b')
    return loop
  }

  it('jumps from B to A, over and over, and asks the page only at the jumps', async () => {
    const loop = await looping()
    expect(loop.getLoop()).toEqual({ a: 2, b: 6 })
    await pass(12_500)
    expect(mocks.jumps.length).toBeGreaterThanOrEqual(3)
    for (const from of mocks.jumps) expect(Math.abs(from - 6)).toBeLessThan(0.15)
    expect(mocks.asked).toBeLessThan(mocks.jumps.length * 3 + 5)
  })

  it('waits while paused, and plans again when it plays or the speed changes', async () => {
    const loop = await looping()
    await pass(1_000)
    const jumps = mocks.jumps.length
    mocks.player.time += 1
    mocks.player.at = Date.now()
    mocks.player.paused = true
    say(track({ playing: false, elapsed: 3 }))
    await pass(20_000)
    expect(mocks.jumps.length).toBe(jumps)
    mocks.player.paused = false
    mocks.player.at = Date.now()
    say(track({ elapsed: 3 }))
    await pass(4_000)
    expect(mocks.jumps.length).toBe(jumps + 1)
    loop.replanLoop()
    await pass(4_100)
    expect(mocks.jumps.length).toBe(jumps + 2)
  })

  it('ends with the song', async () => {
    const loop = await looping()
    const told = vi.fn()
    loop.onLoopChange(told)
    say(track({ url: 'next' }))
    expect(loop.getLoop()).toBeNull()
    expect(told).toHaveBeenCalled()
    const jumps = mocks.jumps.length
    await pass(10_000)
    expect(mocks.jumps.length).toBe(jumps)
  })

  it('says so instead of pretending when the player cannot be reached', async () => {
    const loop = await looping()
    mocks.player.fail = true
    await pass(5_000)
    expect(loop.getLoop()).toBeNull()
    expect(loop.loopFailed()).toBe(true)
  })
})

describe('the sleep timer', () => {
  it('fades out, pauses, and puts the volume back once it is quiet', async () => {
    const sleep = await import('./sleep-timer')
    sleep.startSleepTimer()
    sleep.setSleep(15)
    await pass(15 * 60_000 - 21_000)
    expect(mocks.levels).toEqual([])
    await pass(21_000)
    expect(mocks.press).toHaveBeenCalledExactlyOnceWith('playPause')
    expect(sleep.getSleep()).toBeNull()
    const down = mocks.levels
    expect(down.length).toBeGreaterThan(20)
    expect([...down].sort((x, y) => y - x)).toEqual(down)
    expect(down.at(-1)).toBeLessThan(0.01)
    await pass(1_000)
    expect(mocks.levels.at(-1)).toBe(0.8)
  })

  it('does not start music that is already stopped', async () => {
    const sleep = await import('./sleep-timer')
    sleep.startSleepTimer()
    sleep.setSleep(15)
    mocks.playing = track({ playing: false })
    await pass(15 * 60_000 + 2_000)
    expect(mocks.press).not.toHaveBeenCalled()
  })

  it('ends with the song, wherever the listener moves in it', async () => {
    const sleep = await import('./sleep-timer')
    sleep.startSleepTimer()
    say(track({ elapsed: 10 }))
    sleep.setSleep('track')
    expect(sleep.getSleep()).toEqual({ choice: 'track', endsAt: 88_800 })
    say(track({ elapsed: 80 }))
    expect(sleep.getSleep()?.endsAt).toBe(18_800)
    say(track({ elapsed: 80, playing: false }))
    await pass(60_000)
    expect(mocks.press).not.toHaveBeenCalled()
    say(track({ elapsed: 80 }))
    await pass(18_900)
    expect(mocks.press).toHaveBeenCalledOnce()
  })

  it('puts the volume back when it is stopped halfway, or the app quits', async () => {
    const sleep = await import('./sleep-timer')
    sleep.startSleepTimer()
    for (const stop of [() => sleep.setSleep(null), () => mocks.quit?.()]) {
      mocks.levels = []
      sleep.setSleep(15)
      await pass(15 * 60_000 - 10_000)
      expect(mocks.levels.at(-1)).toBeLessThan(0.4)
      stop()
      expect(mocks.levels.at(-1)).toBe(0.8)
      await pass(30_000)
      expect(mocks.press).not.toHaveBeenCalled()
    }
  })

  it('leaves a muted app muted', async () => {
    mocks.volume = { level: 0.8, muted: true }
    const sleep = await import('./sleep-timer')
    sleep.startSleepTimer()
    sleep.setSleep(15)
    await pass(16 * 60_000)
    expect(mocks.levels).toEqual([])
    expect(mocks.press).toHaveBeenCalledOnce()
  })
})
