<script lang="ts">
  import { onMount } from 'svelte'
  import { trackKey } from '@shared/now-playing'
  import { isLate, listeningWords } from '@shared/stats'
  import type { StatsPeriod, StatsView } from '@shared/stats'
  import Reset from './Reset.svelte'

  /*
   * Settings → Your stats (CLAUDE.md §28): the songs and artists heard most, for how long, and at
   * what hours, for this month, this year or since counting began. Main counts (main/stats.ts); this
   * reads it when it opens, when another period is chosen and when the song changes.
   */

  const PERIODS: { id: StatsPeriod; name: string }[] = [
    { id: 'month', name: 'This month' },
    { id: 'year', name: 'This year' },
    { id: 'all', name: 'All time' }
  ]

  let period = $state<StatsPeriod>('month')
  let stats = $state<StatsView | null>(null)
  let broken = $state<string[]>([])

  const busiest = $derived(Math.max(1, ...(stats?.hours ?? [])))
  const longest = $derived(stats?.topArtists[0]?.seconds ?? 1)
  const since = $derived(
    stats?.since
      ? new Date(`${stats.since}T12:00`).toLocaleDateString([], {
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        })
      : ''
  )

  async function read(): Promise<void> {
    const asked = period
    const answer = await window.bsc.getStats(asked)
    if (asked === period) stats = answer
  }

  function choose(next: StatsPeriod): void {
    period = next
    void read()
  }

  onMount(() => {
    let playing = ''
    const stop = window.bsc.onNowPlaying((track) => {
      const now = track ? trackKey(track) : ''
      if (now === playing) return
      playing = now
      void read()
    })
    void read()
    return stop
  })

  const hourName = (hour: number): string =>
    new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: 'numeric' })

  const lateWords = $derived(
    `${listeningWords(stats?.late.seconds ?? 0)} between ${hourName(23)} and ${hourName(5)}`
  )
  const lateBy = $derived(stats?.late.song?.artist ? ` by ${stats.late.song.artist}` : '')

  const some = (amount: number, one: string, many: string): string =>
    `${amount.toLocaleString()} ${amount === 1 ? one : many}`
</script>

<div data-bsc-stats>
  <div class="periods" role="radiogroup" aria-label="Which stats">
    {#each PERIODS as { id, name } (id)}
      <label class:chosen={period === id}>
        <input
          type="radio"
          name="period"
          value={id}
          checked={period === id}
          onchange={() => choose(id)}
        />
        {name}
      </label>
    {/each}
  </div>

  {#if stats && stats.seconds < 1}
    <p class="empty">
      {stats.since
        ? 'Nothing heard in this time yet.'
        : 'Nothing counted yet. Play something, and it shows up here.'}
    </p>
  {:else if stats}
    <p class="total">{listeningWords(stats.seconds)}</p>
    <p class="help">
      {some(stats.plays, 'play', 'plays')} · {some(stats.songs, 'song', 'songs')} · {some(
        stats.artists,
        'artist',
        'artists'
      )}
    </p>

    <h2 class="group">Top songs</h2>
    <ol class="songs">
      {#each stats.topSongs as song, at (song.key)}
        <li>
          <span class="rank">{at + 1}</span>
          {#if song.artwork && !broken.includes(song.artwork)}
            <img
              src={song.artwork}
              alt=""
              width="40"
              height="40"
              loading="lazy"
              onerror={() => (broken = [...broken, song.artwork])}
            />
          {:else}
            <span class="no-cover"></span>
          {/if}
          <span class="what">
            <span class="name">{song.title}</span>
            <span class="by">{song.artist}</span>
          </span>
          <span class="much">
            <span>{listeningWords(song.seconds)}</span>
            <span class="by">{some(song.plays, 'play', 'plays')}</span>
          </span>
        </li>
      {/each}
    </ol>

    <h2 class="group">Top artists</h2>
    <ol class="artists">
      {#each stats.topArtists as artist, at (artist.name)}
        <li>
          <span class="rank">{at + 1}</span>
          <span class="what">
            <span class="name">{artist.name}</span>
            <span class="bar" style:width="{(artist.seconds / longest) * 100}%"></span>
          </span>
          <span class="much">{listeningWords(artist.seconds)}</span>
        </li>
      {/each}
    </ol>

    <h2 class="group">When you listen</h2>
    <!-- One bar for each hour from midnight; pointing at one names it. -->
    <ol class="hours" data-bsc-stats-hours>
      {#each stats.hours as seconds, hour (hour)}
        <li>
          <span class="tip"
            >{hourName(hour)}: {seconds < 1 ? 'nothing' : listeningWords(seconds)}</span
          >
          <span
            class="column"
            class:none={seconds < 1}
            style:height="{seconds < 1 ? 0 : (seconds / busiest) * 100}%"
          ></span>
          {#if hour % 6 === 0}<span class="tick" aria-hidden="true">{hourName(hour)}</span>{/if}
        </li>
      {/each}
    </ol>
    <p class="help late">
      {#if stats.late.seconds >= 60}
        {lateWords}{#if stats.late.song}, most of all <strong>{stats.late.song.title}</strong
          >{lateBy}{/if}.
      {:else}
        Nothing late at night{isLate(new Date().getHours()) ? ' until now' : ''}.
      {/if}
    </p>
  {/if}

  {#if since}<p class="help since">Counting since {since}.</p>{/if}

  <h2 class="group">Your data</h2>
  <Reset actions={['stats']} ondone={() => void read()} />
</div>

<style>
  p,
  ol {
    margin: 0;
    padding: 0;
  }

  ol {
    list-style: none;
  }

  .periods {
    display: flex;
    gap: 6px;
    padding: 18px 0 14px;
  }

  .periods label {
    padding: 5px 13px;
    border: 1px solid var(--bsc-border);
    border-radius: 999px;
    font-size: 13px;
    cursor: pointer;
  }

  .periods label:hover {
    background: var(--bsc-bg-hover);
  }

  .periods .chosen {
    border-color: var(--bsc-accent);
    color: var(--bsc-accent);
    font-weight: 600;
  }

  .periods label:has(:focus-visible) {
    outline: 2px solid var(--bsc-focus);
    outline-offset: 2px;
  }

  .periods input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  /* The page's one headline: how long it all was. */
  .total {
    font-size: 40px;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
  }

  .empty {
    padding: 8px 0 4px;
    font-size: 14px;
    color: var(--bsc-text-secondary);
  }

  .help {
    max-width: 70ch;
    margin-top: 6px;
    font-size: 13px;
    line-height: 1.45;
    color: var(--bsc-text-secondary);
  }

  .help strong {
    font-weight: 600;
    color: var(--bsc-text-primary);
  }

  .since {
    margin-top: 20px;
  }

  /* The theme list's group heading, as Settings uses for every group. */
  .group {
    margin: 24px 0 4px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--bsc-border);
    font-size: 13px;
    font-weight: 600;
    color: var(--bsc-text-secondary);
  }

  .songs li,
  .artists li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 7px 0;
    font-size: 14px;
  }

  .rank {
    flex: none;
    width: 20px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-align: right;
    color: var(--bsc-text-secondary);
  }

  .songs img,
  .no-cover {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 6px;
    background: var(--bsc-bg-hover);
    object-fit: cover;
  }

  .what {
    display: grid;
    flex: 1;
    gap: 3px;
    min-width: 0;
  }

  .name,
  .by {
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }

  .by {
    font-size: 12px;
    color: var(--bsc-text-secondary);
  }

  .much {
    display: grid;
    flex: none;
    gap: 3px;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .bar {
    height: 4px;
    min-width: 4px;
    border-radius: 999px;
    background: var(--bsc-accent);
  }

  .hours {
    position: relative;
    display: flex;
    gap: 2px;
    height: 130px;
    padding: 26px 0 20px;
  }

  .hours li {
    position: relative;
    display: flex;
    flex: 1;
    align-items: flex-end;
    justify-content: center;
    border-bottom: 1px solid var(--bsc-border);
  }

  .column {
    width: 100%;
    max-width: 22px;
    min-height: 2px;
    border-radius: 4px 4px 0 0;
    background: var(--bsc-accent);
  }

  .column.none {
    min-height: 0;
  }

  .hours li:hover {
    background: var(--bsc-bg-hover);
  }

  /* On one line over the chart, wherever its bar is; read out with the list either way. */
  .tip {
    position: absolute;
    bottom: 100%;
    left: 50%;
    margin-bottom: 5px;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
    translate: -50%;
  }

  .hours li:nth-child(-n + 4) .tip {
    left: 0;
    translate: 0;
  }

  .hours li:nth-child(n + 21) .tip {
    right: 0;
    left: auto;
    translate: 0;
  }

  .hours li:hover .tip {
    opacity: 1;
  }

  .tick {
    position: absolute;
    top: 100%;
    left: 0;
    margin-top: 4px;
    font-size: 12px;
    white-space: nowrap;
    color: var(--bsc-text-secondary);
  }

  .late {
    margin-top: 10px;
  }
</style>
