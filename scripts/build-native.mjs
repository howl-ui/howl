// Build the native addons into resources/native/ (Windows only).
//
// - window-glass draws the Glass setting's live blur under our window (native/window-glass).
// - media-controls is the helper behind every play, skip and volume control: it presses the system
//   media controls' buttons for our own media session, and sets our volume in the system mixer
//   (native/media-controls, used by src/main/playback.ts).
//
// Each is optional at runtime: without it, its feature says so and does nothing, so a machine
// without the Visual Studio C++ build tools can still build and run the app. `--required` (release
// and CI) makes any failure fatal.
//
// Node-API only, so one build loads in any Electron. Compiled straight with Visual Studio's cl.exe
// against native/node-api/node_api.h: node-gyp would also need Python and a download of headers.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const required = process.argv.includes('--required')

const ADDONS = [
  {
    name: 'window-glass',
    file: 'window_glass.cc',
    // Its WRL code predates C++20's stricter rules.
    flags: ['/std:c++17'],
    libraries: ['dwmapi.lib', 'runtimeobject.lib', 'CoreMessaging.lib', 'user32.lib'],
    feature: 'the Glass setting'
  },
  {
    name: 'media-controls',
    file: 'media_controls.cc',
    // C++20, never 17: C++/WinRT under C++17 falls back to <experimental/coroutine>, which Visual
    // Studio 2026's library refuses outright (STL1011).
    flags: ['/std:c++20', '/permissive-', '/DWIN32_LEAN_AND_MEAN', '/DNOMINMAX'],
    libraries: ['windowsapp.lib', 'ole32.lib'],
    feature: 'the playback and volume controls'
  }
]

if (process.platform !== 'win32') {
  console.log('[native] the native addons are Windows only; nothing to build here')
  process.exit(0)
}

const vcvars = findVcvars()
mkdirSync(join(root, 'resources/native'), { recursive: true })

let failed = false
for (const addon of ADDONS) {
  if (!build(addon)) failed = true
}
process.exit(failed && required ? 1 : 0)

/** The script that sets up the newest Visual Studio's 64-bit compiler, or '' where there is none. */
function findVcvars() {
  const vswhere = join(
    process.env['ProgramFiles(x86)'] ?? '',
    'Microsoft Visual Studio/Installer/vswhere.exe'
  )
  if (!existsSync(vswhere)) return ''
  const compiler = 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64'
  const found = spawnSync(
    vswhere,
    ['-latest', '-products', '*', '-requires', compiler, '-property', 'installationPath'],
    { encoding: 'utf8' }
  ).stdout.trim()
  const script = join(found, 'VC/Auxiliary/Build/vcvars64.bat')
  return found && existsSync(script) ? script : ''
}

/** Build one addon and copy it into resources/native/. Answers whether it is there to ship. */
function build({ name, file, flags, libraries, feature }) {
  const source = join(root, 'native', name)
  const out = join(source, 'build')
  const output = join(out, `${name}.node`)
  mkdirSync(out, { recursive: true })
  const compile = [
    'cl /nologo /LD /O2 /MT /EHsc /W4 /utf-8 /bigobj /DNAPI_VERSION=8 /DUNICODE /D_UNICODE',
    ...flags,
    `/I"${join(root, 'native/node-api')}"`,
    `"${join(source, file)}"`,
    '/link',
    `/OUT:"${output}"`,
    ...libraries
  ].join(' ')
  // Two commands in one shell, since the first sets up the second; a file spares cmd's quoting.
  writeFileSync(
    join(out, 'build.cmd'),
    ['@echo off', `call "${vcvars}" >nul`, 'if errorlevel 1 exit /b 1', compile, ''].join(
      '\r\n'
    )
  )
  const result = vcvars
    ? spawnSync('cmd.exe', ['/d', '/c', '.\\build.cmd'], { cwd: out, stdio: 'inherit' })
    : { status: 1 }

  if (result.status !== 0) {
    const message = `[native] ${name} did not build; ${feature} will have no effect in this build`
    if (required) console.error(message)
    else console.warn(message)
    return false
  }

  const shipped = join(root, 'resources/native', `${name}.node`)
  // A running dev app has the shipped copy loaded, and Windows will not let a loaded module be
  // overwritten. Unchanged, there is nothing to copy; changed, say what is holding it.
  if (existsSync(shipped) && readFileSync(shipped).equals(readFileSync(output))) {
    console.log(`[native] resources/native/${name}.node is up to date`)
    return true
  }
  try {
    copyFileSync(output, shipped)
    console.log(`[native] resources/native/${name}.node`)
    return true
  } catch (error) {
    const message = `[native] could not replace resources/native/${name}.node (${error.code}): close any running Howl started from this folder`
    if (required) {
      console.error(message)
      return false
    }
    // Not a release: the copy already there is used, just not the one built now.
    console.warn(message + '; packing the existing copy')
    return existsSync(shipped)
  }
}
