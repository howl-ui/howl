import type { WebContentsView } from 'electron'
import type { ChromeView } from '@shared/themes'
import { isDev } from './env'

/**
 * A theme's `chrome` sections, applied to our own views: the bar, the settings panel, the
 * right-click menu, the status screen.
 *
 * Each view registers once, when it is created, saying which kind it is. From then on it gets
 * the current theme's CSS on every load, and again whenever the theme changes — without the view
 * code knowing anything about themes. The CSS reaches it through `insertCSS`, so our renderers'
 * Content-Security-Policy still decides what a theme can load in them: `data:` images yes,
 * anything from the network no.
 *
 * The overlays drawn on SoundCloud's own bars are not registered. They follow SoundCloud's
 * light/dark setting to match the bar under them (CLAUDE.md §6, "Two colour sources").
 */

/** One of the two sheets a view has: the theme's, and the small one with the cover's colours. */
type Slot = { key: string | null; generation: number }
type Entry = { kind: ChromeView; theme: Slot; cover: Slot }

const views = new Map<WebContentsView, Entry>()
let cssFor: (kind: ChromeView) => string = () => ''
let coverCss = ''

/** Theme this view, now and on every reload, until it is destroyed. */
export function themeChromeView(view: WebContentsView, kind: ChromeView): void {
  const entry: Entry = {
    kind,
    theme: { key: null, generation: 0 },
    cover: { key: null, generation: 0 }
  }
  views.set(view, entry)
  view.webContents.on('did-finish-load', () => {
    // The key is kept on purpose: a sheet inserted while the view was loading belongs to this
    // document, and forgetting its key would leave it stuck under every later theme. Removing a
    // key the new document never had is a no-op.
    void apply(view, entry.theme, cssFor(kind))
    void apply(view, entry.cover, coverCss)
  })
  view.webContents.once('destroyed', () => views.delete(view))
}

/** Switch every themed view to a new theme. `css` answers what each kind of view should get. */
export function setChromeTheme(css: (kind: ChromeView) => string): void {
  cssFor = css
  for (const [view, entry] of views) void apply(view, entry.theme, css(entry.kind))
}

/**
 * The cover's colours over whatever the theme says, once per song: a sheet of its own, so a new
 * song does not send every view its theme and the blood's pictures again.
 */
export function setChromeCover(css: string): void {
  if (css === coverCss) return
  coverCss = css
  for (const [view, entry] of views) void apply(view, entry.cover, css)
}

/**
 * Insert the new stylesheet first, then remove the old one. The other order leaves a frame in
 * which the view has no theme at all, which shows as a flash every time a theme file is saved.
 */
async function apply(view: WebContentsView, slot: Slot, css: string): Promise<void> {
  const generation = ++slot.generation
  const { webContents } = view
  if (webContents.isDestroyed()) return

  const previous = slot.key
  const key = css
    ? await webContents.insertCSS(css).catch((error: unknown) => {
        if (isDev) console.log('[theme] could not insert a sheet:', error)
        return null
      })
    : null

  // A newer call owns this view's stylesheet now; drop ours rather than leak it.
  if (generation !== slot.generation) {
    if (key) void webContents.removeInsertedCSS(key).catch(() => undefined)
    return
  }
  slot.key = key
  if (previous && !webContents.isDestroyed()) {
    await webContents.removeInsertedCSS(previous).catch(() => undefined)
  }
}
