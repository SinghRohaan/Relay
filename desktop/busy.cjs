// Is a full-screen app, a game or a presentation in front? Windows knows, and asking takes a short-lived PowerShell,
// so this is only asked right before something would appear on screen by itself. If it can't be told, the answer is no.
const { execFile } = require('node:child_process')
const ASK = "Add-Type -Name Q -Namespace R -MemberDefinition '[DllImport(\"shell32.dll\")] public static extern int SHQueryUserNotificationState(out int s);'; $s = 0; [void][R.Q]::SHQueryUserNotificationState([ref]$s); $s"
const BUSY = ['2', '3', '4'] // full-screen app, full-screen 3D, presentation mode
let last = 0, was = false
module.exports = () => new Promise(done => {
  if (process.platform !== 'win32') return done(false)
  if (Date.now() - last < 15000) return done(was)
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ASK], { timeout: 8000, windowsHide: true }, (e, out) => { was = !e && BUSY.includes(String(out).trim()); last = Date.now(); done(was) })
})
