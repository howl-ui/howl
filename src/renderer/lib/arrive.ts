/**
 * A panel of ours comes in smeared along its way when "Motion blur" is on: main says so in the
 * view's own address (`arriving` in main/window.ts), so the first frame is already the start of it.
 * The movement is in tokens.css. Imported for its effect, before the view is mounted.
 */
const from = new URLSearchParams(location.search).get('arrive')
if (from === 'side' || from === 'page') document.documentElement.dataset['arrive'] = from

export {}
