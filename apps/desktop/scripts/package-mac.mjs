import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import {
  cp,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  rmdir,
  writeFile,
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { thirdPartyNotices } from '../../../scripts/third-party-notices.mjs'

/**
 * Builds the installable macOS app (Pacenote.app) and its release zip. (pnpm
 * package:mac)
 *
 *   node apps/desktop/scripts/package-mac.mjs
 *
 * The app carries the UI, the bot bundle, the sandbox job bundle and the
 * sandbox/ files in Contents/Resources/app, so it runs without the repository,
 * Node or pnpm. Config and run history stay outside the app (PACENOTE_HOME,
 * default ~/.pacenote).
 *
 * Output: release/Pacenote-v<version>-macos-arm64.app.zip with a .sha256
 * sidecar (the Homebrew cask's source, deploy/homebrew; pnpm install:mac
 * unpacks it). The app is assembled in release/staging.noindex, which Spotlight
 * does not index, and removed once zipped, so Spotlight and Launchpad only list
 * the installed Pacenote. It is built on, and for, Apple silicon: Intel Macs
 * are not supported since v0.5.7.
 *
 * The app carries pacenote-vm (apps/vm, built here with Swift) beside its
 * executable, for the built-in VM sandbox.
 *
 * The app gets an ad-hoc signature, good for this Mac (pnpm install:mac), and
 * pacenote-vm its own, with apps/vm/vm.entitlements. Release builds are signed
 * and notarized from this zip outside this repository, with
 * scripts/entitlements.plist for the app and its helper, and vm.entitlements
 * for pacenote-vm.
 */
if (process.platform !== 'darwin')
  throw new Error('The macOS app can only be built on a Mac.')

// --arch is still taken, for build scripts that pass it, but only arm64.
const { values: flags } = parseArgs({
  options: { arch: { type: 'string', default: 'arm64' } },
})
const arch = flags.arch
if (arch !== 'arm64')
  throw new Error(`Pacenote is built for Apple silicon only, not ${arch}.`)
if (process.arch !== 'arm64')
  throw new Error('Build Pacenote on a Mac with Apple silicon.')

const desktopDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
)
const root = path.resolve(desktopDir, '../..')
const require = createRequire(path.join(desktopDir, 'package.json'))
const { version } = JSON.parse(
  await readFile(path.join(root, 'package.json'), 'utf8')
)
const releaseDir = path.join(root, 'release')
// A ".noindex" directory keeps Spotlight (and so Launchpad) from listing the
// build as an app.
const stagingDir = path.join(releaseDir, 'staging.noindex')
const outputDir = path.join(stagingDir, `mac-${arch}`)
const appPath = path.join(outputDir, 'Pacenote.app')
const resourcesDir = path.join(appPath, 'Contents/Resources')
const appDir = path.join(resourcesDir, 'app')
const zipName = `Pacenote-v${version}-macos-${arch}.app.zip`
const bundleId = 'io.github.ashon.pacenote'

const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: 'inherit', ...options })
const plistSet = (file, values) => {
  for (const [key, value] of Object.entries(values)) {
    // Some prebuilt helper bundles lack a key, so delete and add rather than
    // set.
    try {
      execFileSync('/usr/libexec/PlistBuddy', ['-c', `Delete :${key}`, file], {
        stdio: 'ignore',
      })
    } catch {
      // The key was not there.
    }
    run('/usr/libexec/PlistBuddy', ['-c', `Add :${key} string ${value}`, file])
  }
}

/** Where electronApp() unpacked Electron, removed after packaging */
let extractedElectron

/**
 * Electron.app, unpacked with ditto from electron's own download of its
 * release zip (checksum-verified, cached). The install's copy is not used:
 * electron fetches it only when first run, and ditto unpacks an app bundle
 * with its symlinks and attributes as macOS packed them.
 */
async function electronApp() {
  // @electron/get is electron's own downloader.
  const electronRequire = createRequire(require.resolve('electron'))
  const { downloadArtifact } = electronRequire('@electron/get')
  const { version: electronVersion } = electronRequire('./package.json')
  const zip = await downloadArtifact({
    version: electronVersion,
    platform: 'darwin',
    arch,
    artifactName: 'electron',
  })
  const dir = path.join(stagingDir, `electron-${electronVersion}-${arch}`)
  extractedElectron = dir
  await rm(dir, { recursive: true, force: true })
  run('/usr/bin/ditto', ['-x', '-k', zip, dir])
  return path.join(dir, 'Electron.app')
}

// Outputs of pnpm desktop:build (package:mac runs it first)
const inputs = {
  'apps/desktop/dist': 'dist',
  'apps/web/dist': 'web',
  'build/bot': 'bot',
  'build/tools': 'tools',
  sandbox: 'sandbox',
}
const required = [
  'apps/desktop/dist/main.js',
  'apps/web/dist/index.html',
  'build/bot/index.mjs',
  'build/tools/sandbox-job.mjs',
  'build/tools/history-mcp.mjs',
  'sandbox/ops-broker/dist/server.mjs',
]
for (const file of required) {
  if (!existsSync(path.join(root, file)))
    throw new Error(`${file} is missing. Run pnpm desktop:build first.`)
}

await rm(outputDir, { recursive: true, force: true })
await mkdir(outputDir, { recursive: true })
run('/usr/bin/ditto', [await electronApp(), appPath])
await rm(path.join(resourcesDir, 'default_app.asar'), { force: true })
await rm(path.join(resourcesDir, 'electron.icns'), { force: true })
await mkdir(appDir, { recursive: true })
for (const [from, to] of Object.entries(inputs)) {
  await cp(path.join(root, from), path.join(appDir, to), { recursive: true })
}
await writeFile(
  path.join(appDir, 'package.json'),
  `${JSON.stringify({ name: 'pacenote', productName: 'Pacenote', version, type: 'module', main: 'dist/main.js' }, null, 2)}\n`
)

// Icon: the full-bleed icon set drawn from the svg. The system applies the grid
// and effects.
const iconset = path.join(outputDir, 'Pacenote.iconset')
run('/usr/bin/swift', [
  '-module-cache-path',
  path.join(releaseDir, '.swift-cache'),
  path.join(desktopDir, 'scripts/icon.swift'),
  '--iconset',
  iconset,
])
run('/usr/bin/iconutil', [
  '-c',
  'icns',
  iconset,
  '-o',
  path.join(resourcesDir, 'pacenote.icns'),
])
await rm(iconset, { recursive: true, force: true })

const infoPlist = path.join(appPath, 'Contents/Info.plist')
plistSet(infoPlist, {
  CFBundleDisplayName: 'Pacenote',
  CFBundleName: 'Pacenote',
  CFBundleIdentifier: bundleId,
  CFBundleExecutable: 'Pacenote',
  CFBundleIconFile: 'pacenote.icns',
  CFBundleVersion: version,
  CFBundleShortVersionString: version,
  LSApplicationCategoryType: 'public.app-category.developer-tools',
  // Electron 44 and later need macOS 13 (Ventura); the cask says the same
  // (deploy/homebrew/Casks/pacenote.rb)
  LSMinimumSystemVersion: '13.0',
  // Settings > Devices: macOS asks once before Pacenote looks for your other
  // Macs
  NSLocalNetworkUsageDescription:
    'Pacenote finds your other Macs on this network, so Pace answers on the one you are using.',
  CFBundleDevelopmentRegion: 'en',
})
// pacenote:// links, such as the one the team hub's installer ends with
// (deploy/hub/install.sh) and the one pacenote.dev's join page opens for a
// teammate's share link: macOS opens them in Pacenote.
try {
  execFileSync(
    '/usr/libexec/PlistBuddy',
    ['-c', 'Delete :CFBundleURLTypes', infoPlist],
    { stdio: 'ignore' }
  )
} catch {
  // Electron's own Info.plist has none.
}
for (const command of [
  'Add :CFBundleURLTypes array',
  'Add :CFBundleURLTypes:0 dict',
  `Add :CFBundleURLTypes:0:CFBundleURLName string ${bundleId}.link`,
  'Add :CFBundleURLTypes:0:CFBundleURLSchemes array',
  'Add :CFBundleURLTypes:0:CFBundleURLSchemes:0 string pacenote',
])
  run('/usr/libexec/PlistBuddy', ['-c', command, infoPlist])
// Pacenote reads in English and Korean (docs/i18n.md). macOS takes an app's
// languages from its lproj folders, and Electron brings an empty one for each
// language Chromium has: those go, so macOS offers the app in its own two
// languages only (and its menus and dialogs follow). Korean also gets the
// words macOS shows for the app, the local network prompt.
const LANGUAGES = ['en', 'ko']
for (const name of await readdir(resourcesDir)) {
  if (!name.endsWith('.lproj') || LANGUAGES.includes(name.slice(0, -6)))
    continue
  const dir = path.join(resourcesDir, name)
  if ((await readdir(dir)).length === 0) await rmdir(dir)
}
for (const language of LANGUAGES) {
  await mkdir(path.join(resourcesDir, `${language}.lproj`), { recursive: true })
}
await writeFile(
  path.join(resourcesDir, 'ko.lproj/InfoPlist.strings'),
  '"NSLocalNetworkUsageDescription" = "Pacenote가 이 네트워크에서 내 다른 Mac을 찾아, 지금 쓰는 Mac에서 Pace가 답하게 해요.";\n'
)
// The Bonjour service your Macs find each other by (src/macs/bonjour.ts)
try {
  execFileSync(
    '/usr/libexec/PlistBuddy',
    ['-c', 'Delete :NSBonjourServices', infoPlist],
    {
      stdio: 'ignore',
    }
  )
} catch {
  // The key was not there.
}
run('/usr/libexec/PlistBuddy', [
  '-c',
  'Add :NSBonjourServices array',
  infoPlist,
])
run('/usr/libexec/PlistBuddy', [
  '-c',
  'Add :NSBonjourServices:0 string _pacenote._tcp',
  infoPlist,
])
// Add a device: a new Mac's setup finds the one waiting for it
run('/usr/libexec/PlistBuddy', [
  '-c',
  'Add :NSBonjourServices:1 string _pacenote-setup._tcp',
  infoPlist,
])
try {
  execFileSync(
    '/usr/libexec/PlistBuddy',
    ['-c', 'Delete :ElectronAsarIntegrity', infoPlist],
    {
      stdio: 'ignore',
    }
  )
} catch {
  // The key was not there.
}
await rename(
  path.join(appPath, 'Contents/MacOS/Electron'),
  path.join(appPath, 'Contents/MacOS/Pacenote')
)

const frameworksDir = path.join(appPath, 'Contents/Frameworks')
for (const name of await readdir(frameworksDir)) {
  if (!name.startsWith('Electron Helper') || !name.endsWith('.app')) continue
  const oldName = name.slice(0, -4)
  const newName = oldName.replace('Electron', 'Pacenote')
  const helperDir = path.join(frameworksDir, name)
  const suffix = oldName
    .replace('Electron Helper', '')
    .replace(/[ ()]/g, '')
    .toLowerCase()
  plistSet(path.join(helperDir, 'Contents/Info.plist'), {
    CFBundleDisplayName: newName,
    CFBundleName: newName,
    CFBundleExecutable: newName,
    CFBundleIdentifier: `${bundleId}.helper${suffix ? `.${suffix}` : ''}`,
  })
  await rename(
    path.join(helperDir, 'Contents/MacOS', oldName),
    path.join(helperDir, 'Contents/MacOS', newName)
  )
  await rename(helperDir, path.join(frameworksDir, `${newName}.app`))
}

// The built-in VM sandbox's helper
const vmDir = path.join(root, 'apps/vm')
const vmBin = path.join(appPath, 'Contents/MacOS/pacenote-vm')
run('swift', ['build', '-c', 'release', '--arch', 'arm64'], { cwd: vmDir })
const binDir = execFileSync(
  'swift',
  ['build', '-c', 'release', '--arch', 'arm64', '--show-bin-path'],
  { cwd: vmDir, encoding: 'utf8' }
).trim()
// Signed where it was built as well: the build output is what dev runs use,
// and without the entitlement it starts no VM.
run('/usr/bin/codesign', [
  '--force',
  '--sign',
  '-',
  '--entitlements',
  path.join(vmDir, 'vm.entitlements'),
  path.join(binDir, 'pacenote-vm'),
])
await cp(path.join(binDir, 'pacenote-vm'), vmBin)
// Debug symbols take half its size, and nobody debugs the shipped one.
run('/usr/bin/strip', ['-S', '-x', vmBin])

// Licenses: Pacenote's, the third-party software it bundles (pacenote-vm's
// Swift packages are checked out by now), and Electron's with Chromium's
// notices, from Electron's release beside its app.
await cp(path.join(root, 'LICENSE'), path.join(resourcesDir, 'LICENSE'))
await cp(path.join(root, 'NOTICE'), path.join(resourcesDir, 'NOTICE'))
await writeFile(
  path.join(resourcesDir, 'THIRD-PARTY-NOTICES.txt'),
  `${thirdPartyNotices({ swift: true })}\n`
)
await cp(
  path.join(extractedElectron, 'LICENSE'),
  path.join(resourcesDir, 'LICENSE.electron.txt')
)
await cp(
  path.join(extractedElectron, 'LICENSES.chromium.html'),
  path.join(resourcesDir, 'LICENSES.chromium.html')
)

run('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', appPath])
// --deep signs nested code without entitlements; pacenote-vm needs its own to
// start VMs, and the app is sealed again around it.
run('/usr/bin/codesign', [
  '--force',
  '--sign',
  '-',
  '--entitlements',
  path.join(vmDir, 'vm.entitlements'),
  vmBin,
])
run('/usr/bin/codesign', ['--force', '--sign', '-', appPath])
run('/usr/bin/codesign', ['--verify', '--deep', '--strict', appPath])

// ditto rather than zip: it keeps the signature intact.
const zipPath = path.join(releaseDir, zipName)
await rm(zipPath, { force: true })
run('/usr/bin/ditto', [
  '-c',
  '-k',
  '--sequesterRsrc',
  '--keepParent',
  appPath,
  zipPath,
])
const sha256 = createHash('sha256')
  .update(await readFile(zipPath))
  .digest('hex')
await writeFile(`${zipPath}.sha256`, `${sha256}  ${zipName}\n`)
// Only the zip stays: an unpacked Pacenote.app here would show up next to the
// installed one.
await rm(outputDir, { recursive: true, force: true })
if (extractedElectron)
  await rm(extractedElectron, { recursive: true, force: true })
// Fails while staging still holds another build in progress
await rmdir(stagingDir).catch(() => {})
console.log(`\nZip: ${zipPath}\nInstall locally: pnpm install:mac`)
