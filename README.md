<p align="center">
  <img src="docs/media/banner.svg" alt="Howl: SoundCloud on your desktop, the way it should sound" width="100%">
</p>

<p align="center">
  <a href="https://github.com/howl-ui/howl/releases/latest"><img src="docs/media/download.svg" alt="Download Howl for Windows" height="58"></a>
</p>

<p align="center">
  <a href="https://github.com/howl-ui/howl/releases/latest"><img src="https://img.shields.io/github/v/release/howl-ui/howl?style=flat-square&color=cf1f36&label=version" alt="Latest version"></a>
  <a href="https://github.com/howl-ui/howl/stargazers"><img src="https://img.shields.io/github/stars/howl-ui/howl?style=flat-square&color=f2c14e" alt="Stars"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-15281f?style=flat-square" alt="MIT licence"></a>
  <img src="https://img.shields.io/badge/Windows-x64-15281f?style=flat-square" alt="Windows, 64-bit">
  <img src="https://img.shields.io/badge/Electron-Svelte%205-15281f?style=flat-square" alt="Built with Electron and Svelte 5">
</p>

<p align="center">
  <a href="#the-sound">Sound</a> ·
  <a href="#when-you-minimize-it">Mini player</a> ·
  <a href="#snow-and-themes">Themes</a> ·
  <a href="#your-stats-any-day-of-the-year">Stats</a> ·
  <a href="#install-it">Install</a> ·
  <a href="#questions">Questions</a> ·
  <a href="#build-it-yourself">Build it</a>
</p>

Howl is a free desktop app for SoundCloud. It puts bass boost, speed, pitch and reverb one click from
the song, shows the lyrics while you do something else, and lets it snow on everything.

![Howl in its Christmas theme, with the Sound panel open and snow falling](docs/media/howl.jpg)

## What's in it

|                               | What you get                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| 🔊 **Bass & FX**              | Bass boost, treble, warmth, reverb, echo, 8D, stereo width, vocal cut and volume boost      |
| 🐌 **Speed and pitch**        | 0.5× to 2×, keeping the pitch or bending it like a record. Pitch moves an octave either way |
| 🎛️ **11 ready-made sounds**   | Slowed + reverb, Nightcore, Daycore, 8D, Lo-fi, Karaoke and more. Save and share your own   |
| 🎤 **Synced lyrics**          | Beside the page, full screen, or on the little pill while Howl is minimized                 |
| 💊 **A pill and mini player** | The song, its cover and its buttons stay on screen when you minimize                        |
| ❄️ **Weather**                | Snow, rain, fog, embers, petals or bats, over any theme                                     |
| 🎨 **7 themes**               | Christmas, Howl and five more. Write your own in CSS                                        |
| 📈 **Your stats**             | Top songs, top artists, hours, and what you play late at night. Kept on your computer       |
| 🔁 **Loop and sleep timer**   | Repeat one part of a song, or fade out after a while                                        |
| 🎮 **Discord**                | "Listening to Howl" on your profile, with the song and its cover                            |
| 🧩 **Plugins**                | Visualizer with 472 MilkDrop presets, equaliser, Last.fm. All off until you turn them on    |
| ⌨️ **Shortcuts**              | For almost everything, and you can change every one                                         |

## The sound

Open **Bass & FX** on the player bar, or press <kbd>Ctrl</kbd> <kbd>E</kbd>. Pick a ready-made sound or
move the sliders yourself.

![The Sound panel with Slowed + reverb chosen](docs/media/sound.jpg)

- **Just want bass?** Point at Bass & FX and a bass slider pops up. You can also scroll on the button.
- **Only for this song** keeps a sound for one song and leaves the rest alone.
- **Share a sound**: copy yours as a short code, and a friend pastes it into theirs.
- A limiter keeps boosted songs from clipping.

## When you minimize it

A pill sits at the top of your screen with the cover, the line being sung and dots that follow the music.
It takes your theme's colours, and your weather falls on it.

<p align="center"><img src="docs/media/pills.png" alt="The pill in four themes, one of them showing the song's buttons" width="720"></p>

Point at it for the buttons, scroll on it for the volume, and drag along it to move through the song.

<img src="docs/media/mini-player.png" alt="The mini player: a square cover with the song, a line of its lyrics and three buttons" width="160" align="right">

There's also a **mini player**: the cover as a small card, with the title, the lyrics and the buttons on it.
Drag it wherever you like.

And there's **the howler**. It lives in the top corner, sleeps while nothing plays, headbangs to heavy
bass and sways to slow songs. Click it to play or pause.

<br clear="both">

## Snow and themes

|                       Christmas                        |                     Howl                     |
| :----------------------------------------------------: | :------------------------------------------: |
| ![The Christmas theme](docs/media/theme-christmas.jpg) | ![The Howl theme](docs/media/theme-howl.jpg) |

Dark Cloud, Glassmorphism, Hover, Nocturnal and Postmorphic come with it too. The weather works with all
of them, and the buttons can take their colour from each song's cover.

Want your own? A theme is one CSS file: [how to make one](docs/CUSTOM_THEMES.md).

## Your stats, any day of the year

No waiting for December. See your month, your year or all of it whenever you like.

![Your stats: hours listened and top songs](docs/media/stats.jpg)

<p align="center"><img src="docs/media/hours.jpg" alt="A chart of the hours of the day you listen" width="620"></p>

<sub>The songs and artists in these two pictures are made up.</sub>

It counts from the day you install Howl, on your computer only. Nothing is sent anywhere, and you can
clear it or turn it off.

## Install it

1. Download **`Howl-1.0.0-win-x64.msi`** from the [latest release](https://github.com/howl-ui/howl/releases/latest).
2. Open it. Windows may say it doesn't know the publisher, because the installer isn't signed (that
   costs money every year). Choose **More info**, then **Run anyway**.
3. Open Howl and sign in to SoundCloud.

It installs for your account only and doesn't need an administrator password. It's made and tested on
Windows 11. There are no Mac or Linux downloads.

> [!IMPORTANT]
> **Some songs won't play.** SoundCloud protects part of its catalogue with DRM, and that needs a signed
> build, which this one isn't. Those songs are skipped; everything else plays. You can
> [sign a build yourself for free](docs/PROTECTED_SONGS.md).

## Shortcuts

| Keys                                                                                            | What they do                       |
| ----------------------------------------------------------------------------------------------- | ---------------------------------- |
| <kbd>Ctrl</kbd> <kbd>E</kbd>                                                                    | Open and close the Sound panel     |
| <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>E</kbd>                                                   | All effects off and on, to compare |
| <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>.</kbd> and <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>,</kbd> | Faster and slower                  |
| <kbd>Ctrl</kbd> <kbd>L</kbd>                                                                    | Loop a part: start, end, stop      |
| <kbd>Ctrl</kbd> <kbd>,</kbd>                                                                    | Settings                           |

Change any of them in Settings → Shortcuts.

## Questions

<details>
<summary><b>Is it free?</b></summary>
<br>

Yes, and the code is all here under the MIT licence.

</details>

<details>
<summary><b>Is it made by SoundCloud?</b></summary>
<br>

No. Howl isn't made, approved or supported by SoundCloud. It opens SoundCloud's own website in a window of
its own and builds around it. You sign in on SoundCloud's page, as in a browser.

</details>

<details>
<summary><b>Google won't let me sign in</b></summary>
<br>

Google sometimes refuses sign-ins from apps. Sign in with your email instead, or
[bring over the sign-in from your browser](docs/BROWSER_SESSION_IMPORT.md).

</details>

<details>
<summary><b>What does Howl send, and where?</b></summary>
<br>

SoundCloud works as it does in a browser. While lyrics are showing, on the page or on the pill and mini
player, the song's title, artist and length go to [LRCLIB](https://lrclib.net) to find them. The
Discord card goes to the Discord app on your computer. Plugins such as Last.fm send nothing until you
turn them on. Howl has no tracking of its own.

</details>

<details>
<summary><b>Does it block ads?</b></summary>
<br>

It skips the audio ads between songs. Blocking other ads and trackers is a separate switch in Settings →
Advanced, off until you turn it on.

</details>

<details>
<summary><b>Will it update itself?</b></summary>
<br>

Not yet. New versions go on the [releases page](https://github.com/howl-ui/howl/releases). A new installer
replaces the old version and keeps your settings and sign-in. To hear about them, choose
**Watch → Custom → Releases** at the top of this page.

</details>

<details>
<summary><b>Can changing the speed get me blocked?</b></summary>
<br>

The effects are added after the sound leaves SoundCloud's page, so the page doesn't see them. Speed and
loops have to change SoundCloud's own player, which it could notice. Howl leaves the player alone while
the speed is 1× and nothing loops.

</details>

<details>
<summary><b>Something's broken</b></summary>
<br>

- **The sound is odd**: press <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>E</kbd>, or choose Normal in the Sound panel.
- **The window is blank**: start Howl with `--safe-mode`. That turns off effects, themes, ad blocking and
  hardware acceleration for one launch.
- **SoundCloud keeps blocking you**: set the speed to 1×, turn the Downloader plugin off, then use
  Settings → Advanced → Clear cache and site data.

Still broken? [Tell me about it](https://github.com/howl-ui/howl/issues/new/choose).

</details>

## Build it yourself

You need Node.js 22.12 or later.

```bash
git clone https://github.com/howl-ui/howl.git
cd howl
npm install
npm run dev
```

`npm run dist:msi` makes the installer. [CONTRIBUTING.md](CONTRIBUTING.md) has the rest, and there are
guides for making [themes](docs/CUSTOM_THEMES.md) and [plugins](docs/CUSTOM_PLUGINS.md).

## Like it?

**[Give it a star ⭐](https://github.com/howl-ui/howl)**. It helps other people find Howl. Ideas are welcome
too: [open an issue](https://github.com/howl-ui/howl/issues/new/choose) and say what's missing.

## Credits

Howl is a fork of [BetterSoundCloud](https://github.com/AlirezaKJ/BetterSoundCloud) by
[AlirezaKJ](https://github.com/AlirezaKJ) and its contributors. The foundation is theirs: the app
around SoundCloud's page, lyrics, plugins, five of the themes, ad blocking and much more. If you don't
need the noise and the snow, go and use theirs.

Lyrics come from [LRCLIB](https://lrclib.net), pitch shifting from
[Signalsmith Stretch](https://github.com/Signalsmith-Audio/signalsmith-stretch), and MilkDrop from
[Butterchurn](https://github.com/jberg/butterchurn).

[MIT licence](LICENSE). SoundCloud is a trademark of SoundCloud, used here only to say what the app is for.
