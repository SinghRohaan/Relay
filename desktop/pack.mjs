// Makes release/Relay-win32-x64/Relay.exe and the zip people download. Copies only what the widget needs, then packages it.
// It connects to `server` in package.json, or to RELAY_URL if that is set while packing.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { packager } from '@electron/packager'
const root = new URL('./', import.meta.url), own = JSON.parse(fs.readFileSync(new URL('package.json', root), 'utf8')), at = p => new URL(p, root), path = p => decodeURIComponent(at(p).pathname).replace(/^\/([A-Z]:)/, '$1')
const FILES = ['main.cjs', 'preload.cjs', 'reminders.cjs', 'talk.cjs', 'link.cjs', 'busy.cjs', 'icon.png']
fs.rmSync(at('.stage/'), { recursive: true, force: true }); fs.mkdirSync(at('.stage/'))
for (const f of FILES.filter(f => f.endsWith('.cjs'))) execFileSync(process.execPath, ['--check', path(f)]) // never pack a file that can't start
for (const f of FILES) fs.copyFileSync(at(f), at('.stage/' + f))
fs.cpSync(at('dist/'), at('.stage/dist/'), { recursive: true })
fs.writeFileSync(at('.stage/package.json'), JSON.stringify({ name: 'relay', productName: 'Relay', version: own.version, main: 'main.cjs', server: new URL(process.env.RELAY_URL ?? own.server).origin }))
const electronVersion = JSON.parse(fs.readFileSync(at('node_modules/electron/package.json'), 'utf8')).version
console.log(await packager({ dir: path('.stage'), out: path('release'), name: 'Relay', platform: 'win32', arch: 'x64', electronVersion, icon: path('icon.ico'), overwrite: true, asar: true, quiet: true, electronZipDir: undefined }))

// The download is made from what was just built, then read back: an old zip must never be served.
const tar = (process.env.SystemRoot ?? 'C:/Windows') + '/System32/tar.exe', fresh = path('release/Relay-new.zip'), inside = 'Relay-win32-x64/resources/app.asar'
fs.rmSync(fresh, { force: true }); execFileSync(tar, ['-a', '-cf', fresh, '-C', path('release'), 'Relay-win32-x64'])
const sum = b => createHash('sha256').update(b).digest('hex'), names = execFileSync(tar, ['-tf', fresh], { encoding: 'utf8' })
if (!names.includes('Relay-win32-x64/Relay.exe') || sum(execFileSync(tar, ['-xOf', fresh, inside], { maxBuffer: 1e9 })) !== sum(fs.readFileSync(at('release/' + inside)))) throw new Error('The zip does not match the build.')
fs.renameSync(fresh, path('release/Relay-windows.zip')); console.log('release/Relay-windows.zip matches the build,', Math.round(fs.statSync(at('release/Relay-windows.zip')).size / 1e6), 'MB')
