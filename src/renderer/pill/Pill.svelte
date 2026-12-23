<script lang="ts">
  import { onMount } from 'svelte'
  import { dotColumns, dotPeaks, pillDots } from '@shared/mini-player'
  import type { NowPlaying } from '@shared/now-playing'
  import { formatClock } from '@shared/showcase'
  import Howler from '../lib/Howler.svelte'
  import { moveByHand } from '../lib/by-hand'
  import { howlVolume } from '../lib/howl-volume.svelte'
  import { sungLine } from '../lib/sung-line.svelte'
  import { wheelSteps } from '../lib/wheel-steps'
  import { windowDrag } from '../lib/window-drag'

  /*
   * The pill at the top of the screen while Howl's window is minimized (main/mini-player.ts,
   * CLAUDE.md §26), from the user's own picture of one: liquid metal, in the theme's colours, with
   * the cover at one end and dots at the other, which follow the music. While the song has timed
   * lyrics it is wider, with the line being sung between them (the song's name between lines).
   * Pointing at it brings the song's name, controls and a line to move along the song by; the wheel
   * turns Howl's volume.
   */

  /** No frame for this long means nothing is heard. */
  const SILENT_AFTER_MS = 400
  /** How long the volume stands in the title's place after the wheel. */
  const SAY_MS = 1100
  /**
   * SoundCloud's clock is late after a jump, by over 2 s while its window is minimized (2026-12-23):
   * the line stays where it was let go until the clock is there, or this long.
   */
  const SEEK_SETTLES_MS = 5000

  let track = $state<NowPlaying | null>(null)
  let brokenArtwork = $state('')
  /** How lit each dot is, from the sound; null, and they keep a beat of their own. */
  let dots = $state<number[] | null>(null)
  let peaks: number[] = []
  const sung = sungLine()
  const sound = howlVolume()
  /** In the title's place for a moment: the volume. */
  let said = $state('')
  let sayTimer: ReturnType<typeof setTimeout> | null = null
  /** Where the line is being dragged to, or was let go; null, and it follows the song. */
  let seeking = $state<number | null>(null)
  let seekTimer: ReturnType<typeof setTimeout> | null = null
  /** Let go here, and the song's clock is not there yet. */
  let sentTo: number | null = null

  const playing = $derived(track?.playing === true)
  const artwork = $derived(track && track.artwork !== brokenArtwork ? track.artwork : '')
  /** Whole, on resting there: the pill has room for a few words. */
  const name = $derived([track?.title, track?.artist].filter(Boolean).join(' · '))
  const length = $derived(track?.duration ?? 0)
  const at = $derived(Math.min(length, seeking ?? track?.elapsed ?? 0))
  const title = $derived(
    seeking === null
      ? said || (track?.title ?? 'Nothing is playing')
      : `${formatClock(at)} / ${formatClock(length)}`
  )
  const drag = windowDrag(() => window.bsc.miniAction('open'))

  const turnVolume = wheelSteps((by) => {
    sound.turn(by)
    said = sound.level === null ? 'No sound to turn yet' : `Volume ${sound.level}%`
    if (sayTimer) clearTimeout(sayTimer)
    sayTimer = setTimeout(() => (said = ''), SAY_MS)
  })

  function dragLine(to: number): void {
    if (seekTimer) clearTimeout(seekTimer)
    sentTo = null
    seeking = to
  }

  function followSong(): void {
    if (seekTimer) clearTimeout(seekTimer)
    sentTo = null
    seeking = null
  }

  function letLineGo(to: number): void {
    dragLine(to)
    window.bsc.miniSeek(to)
    sentTo = to
    seekTimer = setTimeout(followSong, SEEK_SETTLES_MS)
  }

  onMount(() => {
    let silent: ReturnType<typeof setTimeout> | null = null
    const stopFrames = window.bsc.onVisualFrame((frame) => {
      const columns = dotColumns(frame.bands)
      peaks = dotPeaks(columns, peaks)
      dots = pillDots(columns, peaks)
      if (silent) clearTimeout(silent)
      silent = setTimeout(() => {
        dots = null
      }, SILENT_AFTER_MS)
    })
    const stopLyrics = sung.start()
    const stop = window.bsc.onNowPlaying((next) => {
      // The mixer has our sound only once something has played, and other things can turn it too.
      if (sound.level === null || next?.playing !== track?.playing) void sound.read()
      const there = sentTo !== null && next && Math.abs(next.elapsed - sentTo) <= 3
      if (there || next?.title !== track?.title) followSong()
      track = next
      sung.follow(next)
    })
    void window.bsc.getNowPlaying().then((now) => {
      track = now
      sung.follow(now)
    })
    void sound.read()
    // The dots, and the weather too: so little of it is on the pill that drawing it is cheap.
    const stopMoving = moveByHand(document, 20)
    return () => {
      stopMoving()
      if (sayTimer) clearTimeout(sayTimer)
      if (seekTimer) clearTimeout(seekTimer)
      stop()
      stopLyrics()
      stopFrames()
      if (silent) clearTimeout(silent)
    }
  })
</script>

{#snippet button(label: string, path: string, onclick: () => void)}
  <button type="button" title={label} aria-label={label} {onclick}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
  </button>
{/snippet}

<section
  class="pill"
  data-bsc-pill
  aria-label="Howl, at the top of the screen"
  onwheel={turnVolume}
>
  <!-- The metal: the theme's own surface, with light and shade bent by two folds in it. -->
  <svg class="metal" viewBox="0 0 248 40" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <filter id="soft" x="-20%" y="-60%" width="140%" height="220%">
        <feGaussianBlur stdDeviation="2.4" />
      </filter>
      <filter id="fine" x="-10%" y="-60%" width="120%" height="220%">
        <feGaussianBlur stdDeviation="0.8" />
      </filter>
    </defs>
    <g filter="url(#soft)">
      <path
        class="shade"
        d="M61 8C74 11 86 7 98 8C104 16 101 27 108 33C92 34 78 38 66 33C59 25 60 16 61 8Z"
      />
      <path
        class="shade"
        d="M148 7C158 8 170 8 180 9C176 17 181 27 194 33C180 35 172 32 167 25C162 17 156 11 148 7Z"
      />
      <path
        class="light"
        d="M181 11C196 9 214 14 232 16C238 22 234 30 222 33C206 36 192 33 186 26C182 21 180 16 181 11Z"
      />
      <path class="light" d="M50 9C55 15 53 26 57 34L48 34C45 25 46 16 50 9Z" />
      <path
        class="light"
        d="M112 12C124 10 138 11 148 14C156 20 158 27 164 32C146 29 126 29 112 32C105 26 106 17 112 12Z"
      />
    </g>
    <g filter="url(#fine)">
      <path
        class="light"
        d="M68 17C74 13 83 15 89 21C94 26 92 31 84 32C76 34 68 32 66 27C65 23 65 19 68 17Z"
      />
      <path
        class="shade"
        d="M192 9C204 5 224 5 232 12C234 16 229 17 222 17C210 17 200 14 192 9Z"
      />
      <path
        class="edge dark"
        d="M14 13C24 5 42 6 56 7C70 11 84 8 104 6.6C128 6 146 7 160 8C178 9 196 6 212 5.6C226 6 234 10 239 16"
      />
      <path
        class="edge"
        d="M16 33C32 36 50 33.5 64 36C80 38 96 34 114 33.5C134 33 152 33 170 33.5C188 35 206 37 224 34"
      />
      <path class="edge bright" d="M22 3.4C60 2 180 2 226 3.4" />
    </g>
  </svg>

  <button class="open" type="button" aria-label="Open Howl" title={name} {...drag}>
    <span class="cover">
      {#if artwork}
        <img src={artwork} alt="" draggable="false" onerror={() => (brokenArtwork = artwork)} />
      {:else}
        <Howler howling={playing} size={27} small />
      {/if}
    </span>
    {#if sung.timed}
      <span class="line" data-bsc-pill-lyric><span>{sung.text || track?.title}</span></span>
    {/if}
    <span class="title">{title}</span>
    <span class="dots" class:playing class:heard={dots !== null}>
      {#each { length: 8 }, at}
        <span style:opacity={playing && dots ? 0.35 + 0.65 * (dots[at] ?? 0) : null}></span>
      {/each}
    </span>
  </button>

  {#if length > 0}
    <input
      class="seek"
      type="range"
      min="0"
      max={length}
      step="1"
      aria-label="Where in the song"
      aria-valuetext={`${formatClock(at)} of ${formatClock(length)}`}
      value={at}
      style:--bsc-range-fill="{(at / length) * 100}%"
      oninput={(e) => dragLine(e.currentTarget.valueAsNumber)}
      onchange={(e) => letLineGo(e.currentTarget.valueAsNumber)}
    />
  {/if}

  <div class="controls">
    {@render button('Previous track', 'M18.5 6v12L9 12zM5.5 6v12', () =>
      window.bsc.pressPlayback('previous')
    )}
    {@render button(
      playing ? 'Pause' : 'Play',
      playing ? 'M8.5 5.5v13M15.5 5.5v13' : 'M8 5.5v13L19 12z',
      () => window.bsc.pressPlayback('playPause')
    )}
    {@render button('Next track', 'M5.5 6v12l9.5-6zM18.5 6v12', () =>
      window.bsc.pressPlayback('next')
    )}
    {@render button('Close the pill', 'M7 7l10 10M17 7 7 17', () =>
      window.bsc.miniAction('close')
    )}
  </div>
</section>

<style>
  :global(html),
  :global(body) {
    height: 100%;
    background: transparent;
    overflow: hidden;
  }

  /* The weather falls on the page itself: inside the pill's corners, not its window's. */
  :global(html) {
    clip-path: inset(0 round 20px);
  }

  .pill {
    position: fixed;
    inset: 0;
    border-radius: 20px;
    background: linear-gradient(
      color-mix(in srgb, var(--bsc-bg-secondary) 86%, #fff),
      var(--bsc-bg-secondary) 40%,
      color-mix(in srgb, var(--bsc-bg-primary) 80%, #000)
    );
    color: var(--bsc-text-primary);
    overflow: hidden;
    user-select: none;
  }

  /* The lit rim. */
  .pill::after {
    position: absolute;
    inset: 0;
    border: 1px solid color-mix(in srgb, var(--bsc-bg-secondary) 62%, var(--bsc-text-primary));
    border-radius: inherit;
    box-shadow: inset 0 -2px 3px rgb(0 0 0 / 30%);
    content: '';
    pointer-events: none;
  }

  .metal {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }

  /* Faint enough that the theme's ink keeps 4.5:1 on every fold. */
  .shade {
    fill: #000;
    fill-opacity: 0.3;
  }

  .light {
    fill: #fff;
    fill-opacity: 0.09;
  }

  .edge {
    fill: none;
    stroke: #fff;
    stroke-opacity: 0.3;
    stroke-width: 1.5;
  }

  .edge.dark {
    stroke: #000;
  }

  .edge.bright {
    stroke-opacity: 0.6;
    stroke-width: 1.8;
  }

  button {
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
  }

  .open {
    position: absolute;
    inset: 0;
    width: 100%;
    border-radius: 20px;
  }

  .cover {
    position: absolute;
    top: 6.5px;
    left: 13px;
    display: grid;
    place-items: center;
    width: 27px;
    height: 27px;
    border-radius: 6px;
    overflow: hidden;
  }

  .cover img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .title {
    position: absolute;
    top: 0;
    right: 108px;
    left: 47px;
    font-size: 12px;
    font-weight: 600;
    line-height: 31px;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
    opacity: 0;
  }

  /* Two rows of the line being sung, in the middle of what is between the cover and the dots. */
  .line {
    position: absolute;
    top: 0;
    right: 52px;
    bottom: 0;
    left: 48px;
    display: grid;
    place-items: center;
    font-size: 12px;
    font-weight: 600;
    line-height: 15px;
    text-align: center;
  }

  .line span {
    display: -webkit-box;
    overflow: hidden;
    text-wrap: balance;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .dots {
    position: absolute;
    top: 14.5px;
    right: 15px;
    display: grid;
    grid-template-columns: repeat(4, 4px);
    gap: 3px;
  }

  .dots span {
    height: 4px;
    border-radius: 0.5px;
    background: var(--bsc-dot-1, var(--bsc-accent));
  }

  .dots:not(.playing) {
    opacity: 0.45;
  }

  /* Until there is sound to follow: a slow beat along the columns, a few steps a second. */
  .dots.playing:not(.heard) span {
    animation: beat 1.2s steps(3) infinite alternate;
  }

  .dots span:nth-child(4n + 2) {
    background: var(--bsc-dot-2, var(--bsc-accent));
    animation-delay: -0.4s !important;
  }

  .dots span:nth-child(4n + 3) {
    background: var(--bsc-dot-3, var(--bsc-accent));
    animation-delay: -0.9s !important;
  }

  .dots span:nth-child(4n) {
    background: var(--bsc-dot-4, var(--bsc-accent));
    animation-delay: -1.5s !important;
  }

  @keyframes beat {
    from {
      opacity: 1;
    }

    to {
      opacity: 0.3;
    }
  }

  /* Along the foot, under the title and the controls: thin to look at, taller to take hold of. */
  .seek {
    position: absolute;
    right: 16px;
    bottom: 1px;
    left: 47px;
    height: 13px;
    opacity: 0;
    pointer-events: none;
  }

  .seek::-webkit-slider-runnable-track {
    height: 3px;
  }

  .seek::-webkit-slider-thumb {
    width: 9px;
    height: 9px;
    margin-top: -3px;
    box-shadow: none;
  }

  .seek:focus-visible {
    outline: 2px solid var(--bsc-focus);
    outline-offset: -2px;
    border-radius: 6px;
  }

  .controls {
    position: absolute;
    top: 4px;
    right: 9px;
    display: flex;
    opacity: 0;
    pointer-events: none;
  }

  .controls button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 50%;
  }

  .controls button:hover {
    background: var(--bsc-bg-hover);
  }

  .controls svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  /* There while it is pointed at, or a key has moved onto it, in the dots' place. */
  .pill:hover .title,
  .pill:hover .controls,
  .pill:hover .seek,
  .pill:has(.seek:active, :focus-visible) .title,
  .pill:has(.seek:active, :focus-visible) .controls,
  .pill:has(.seek:active, :focus-visible) .seek {
    opacity: 1;
    pointer-events: auto;
  }

  .pill:hover .title {
    pointer-events: none;
  }

  .pill:hover .dots,
  .pill:hover .line,
  .pill:has(.seek:active, :focus-visible) .dots,
  .pill:has(.seek:active, :focus-visible) .line {
    display: none;
  }
</style>
