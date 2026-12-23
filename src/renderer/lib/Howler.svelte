<script lang="ts">
  import { onMount } from 'svelte'
  import type { Pose } from '@shared/dance'
  import faceUrl from '../../../resources/art/face.png?inline'
  import mouthUrl from '../../../resources/art/mouth.png?inline'
  import smallFaceUrl from '../../../resources/art/face-small.png?inline'
  import smallMouthUrl from '../../../resources/art/mouth-small.png?inline'
  import { moveByHand } from './by-hand'

  /*
   * The character from the app's logo, in ink: howling while something plays, asleep while nothing
   * does. Both are the one drawing (scripts/build-art.ps1). Its eyes are closed already, so asleep
   * is the same face with its mouth shut, which is drawn here.
   *
   * The pictures are masks over the text colour, so it follows the theme. It moves a few times a
   * second, like something drawn by hand, whatever the system says about motion: which of the two
   * it is doing is what it is there to say, and the movement is a few pixels (CLAUDE.md §27).
   */
  let {
    howling,
    size,
    small = false,
    pose = null
  }: {
    howling: boolean
    size: number
    small?: boolean
    /** Where the music has it (shared/dance.ts); null, and it shakes by itself. */
    pose?: Pose | null
  } = $props()

  const dancing = $derived(howling ? pose : null)

  let drawn: HTMLElement
  onMount(() => moveByHand(drawn, 12))

  // Where each picture was cut from the drawing, so the mouth and the sound are drawn in its places.
  const view = $derived(small ? '172 60 390 390' : '128 20 480 480')
</script>

<span
  bind:this={drawn}
  class="howler"
  class:howling
  class:dancing
  style:width="{size}px"
  style:height="{size}px"
  style:transform={dancing &&
    `translateY(${dancing.down * 13}%) rotate(${dancing.turn}deg) scaleY(${1 - dancing.down * 0.1})`}
  style:--loud={dancing?.mouth}
  aria-hidden="true"
  data-bsc-howler={howling ? 'howling' : 'asleep'}
>
  <span class="ink head" style:mask-image="url({small ? smallFaceUrl : faceUrl})"></span>
  {#if howling}
    <span class="ink mouth" style:mask-image="url({small ? smallMouthUrl : mouthUrl})"></span>
  {/if}
  <svg viewBox={view} class:small>
    {#if howling}
      <g class="sound">
        <path d="M452 330q30 44 0 90" />
        <path d="M486 306q48 68 0 138" />
        <path d="M277 330q-30 44 0 90" />
        <path d="M243 306q-48 68 0 138" />
      </g>
    {:else}
      <path class="shut" d="M344 372q10 9 20 0q10 9 20 0" />
      <path class="shut" d="M314 398L364 424L414 398" />
      <g class="snore">
        <path d="M470 150h34l-34 40h34" />
        <path d="M516 92h26l-26 30h26" />
      </g>
    {/if}
  </svg>
</span>

<style>
  .howler {
    position: relative;
    display: block;
    flex: none;
    transform-origin: 50% 90%;
    animation: sleep 4.8s steps(10) infinite alternate;
  }

  .howling {
    animation: shake 0.9s steps(6) infinite;
  }

  /* Moved by the music instead (`pose`). */
  .dancing,
  .dancing .mouth,
  .dancing .sound path {
    animation: none;
  }

  .dancing .mouth {
    transform: scale(calc(0.9 + var(--loud) * 0.22), calc(0.8 + var(--loud) * 0.42));
  }

  .dancing .sound path {
    opacity: calc(var(--loud) * 1.6);
  }

  .dancing .sound path:nth-child(even) {
    opacity: calc(var(--loud) * 2.4 - 0.7);
  }

  .ink {
    position: absolute;
    inset: 0;
    background: currentcolor;
    mask-size: 100% 100%;
  }

  .mouth {
    transform-origin: 49.4% 70%;
    animation: howl 0.9s steps(6) infinite;
  }

  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    fill: none;
    stroke: currentcolor;
    stroke-width: 4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  svg.small {
    stroke-width: 9;
  }

  .sound path {
    stroke: var(--bsc-accent);
    animation: sound 0.9s steps(6) infinite;
  }

  .sound path:nth-child(even) {
    animation-delay: 0.18s;
  }

  .snore path {
    stroke: var(--bsc-text-secondary);
    animation: snore 3.2s steps(12) infinite;
  }

  .snore path:last-child {
    animation-delay: 1.1s;
  }

  @keyframes sleep {
    from {
      transform: translateY(0) rotate(0.6deg);
    }
    to {
      transform: translateY(2.5%) rotate(-0.6deg);
    }
  }

  @keyframes shake {
    0%,
    100% {
      transform: rotate(-1.2deg);
    }
    50% {
      transform: rotate(1.2deg) translateY(-2%);
    }
  }

  @keyframes howl {
    0%,
    100% {
      transform: scale(0.94);
    }
    45% {
      transform: scale(1.09, 1.12);
    }
  }

  @keyframes sound {
    0% {
      opacity: 0;
    }
    40% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }

  @keyframes snore {
    0% {
      opacity: 0;
      transform: translate(-10px, 14px);
    }
    40% {
      opacity: 1;
    }
    100% {
      opacity: 0;
      transform: translate(8px, -18px);
    }
  }
</style>
