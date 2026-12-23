/**
 * Howl's volume in the system mixer, for the two small windows that turn it (the mini player and the
 * pill). `level` is 0 to 100, or null while there is no sound of ours whose volume could be set.
 */
export function howlVolume() {
  let level = $state<number | null>(null)
  let setting = false

  async function read(): Promise<void> {
    const now = await window.bsc.miniVolume(null)
    if (!setting) level = now && Math.round(now.level * 100)
  }

  /** A dragged slider asks dozens of times a second: one at a time, ending on the newest. */
  async function set(next: number): Promise<void> {
    level = Math.min(100, Math.max(0, next))
    if (setting) return
    setting = true
    let sent = -1
    while (level !== null && level !== sent) {
      sent = level
      await window.bsc.miniVolume(sent / 100)
    }
    setting = false
  }

  return {
    get level(): number | null {
      return level
    },
    read,
    set,
    /** One notch of the wheel. */
    turn(by: 1 | -1): void {
      if (level !== null) void set(level + by * 4)
    }
  }
}
