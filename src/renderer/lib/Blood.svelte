<script lang="ts">
  import { onMount } from 'svelte'
  import { bloodMoves, moveBlood, newBlood } from '@shared/blood'
  import { BLOOD_RED } from '@shared/cover-colour'
  import type { Rgb } from '@shared/showcase'
  import { drawDue } from '@shared/visualizer'
  import type { VisualFrame } from '@shared/visualizer'
  import { bloodPainter } from './blood'

  /*
   * The Visualizer's blood (CLAUDE.md §22): strands that stretch with what is heard and are thrown
   * by every kick, hanging from the top of a room, or `rising` out of a pool above the player.
   * shared/blood.ts moves it, lib/blood.ts draws it, on the same frames as the other looks and at
   * the same pace. It moves under reduced motion too: it was switched on by name (§25).
   */
  let {
    rising = false,
    motionBlur,
    colour
  }: { rising?: boolean; motionBlur: boolean; colour: Rgb | null } = $props()

  /** No frame for this long means no sound. */
  const SILENT_AFTER_MS = 150

  let canvas: HTMLCanvasElement
  let wake = (): void => undefined

  // A new song's colour runs in even while nothing is heard.
  $effect(() => {
    void colour
    wake()
  })

  onMount(() => {
    const painter = bloodPainter(canvas)
    if (!painter) return
    const blood = newBlood(rising)
    let heard: VisualFrame | null = null
    let heardAt = 0
    let last = performance.now()
    let raf = 0
    let drawn = colour ?? BLOOD_RED

    const tick = (now: number): void => {
      raf = requestAnimationFrame(tick)
      if (!drawDue(now, last)) return
      const quiet = now - heardAt > SILENT_AFTER_MS
      moveBlood(blood, quiet ? null : (heard?.bands ?? null), (now - last) / 1000)
      const wanted = colour ?? BLOOD_RED
      const share = 1 - Math.exp(-(now - last) / 350)
      drawn = {
        r: drawn.r + (wanted.r - drawn.r) * share,
        g: drawn.g + (wanted.g - drawn.g) * share,
        b: drawn.b + (wanted.b - drawn.b) * share
      }
      const running =
        Math.abs(wanted.r - drawn.r) +
          Math.abs(wanted.g - drawn.g) +
          Math.abs(wanted.b - drawn.b) >
        2
      last = now
      painter.paint(blood, now / 1000, motionBlur, drawn)
      if (quiet && !running && !bloodMoves(blood)) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    }
    const start = (): void => {
      if (raf) return
      last = performance.now() - 16
      raf = requestAnimationFrame(tick)
    }

    wake = start
    const stop = window.bsc.onVisualFrame((frame) => {
      heard = frame
      heardAt = performance.now()
      start()
    })
    // Settled at rest from the start, and again at a new size.
    window.addEventListener('resize', start)
    start()
    return () => {
      stop()
      window.removeEventListener('resize', start)
      if (raf) cancelAnimationFrame(raf)
      painter.stop()
    }
  })
</script>

<canvas bind:this={canvas} aria-hidden="true" data-bsc-visualizer data-look="blood"></canvas>

<style>
  canvas {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
