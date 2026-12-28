// Relay on the desktop: one small see-through window with a pixel person who can be dragged anywhere, lives there, and shows short reminders.
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, powerMonitor, nativeImage, systemPreferences } = require('electron')
const fs = require('node:fs'), path = require('node:path')
const { tick, fresh } = require('./reminders.cjs'), { talk, purr, step } = require('./talk.cjs'), account = require('./link.cjs'), screenBusy = require('./busy.cjs')

const W = 620, H = 232, WALK = 72, RUN = 190, CARD = 310, STEP = 30, AWAY = 2 * 3600000
const FILE = () => path.join(app.getPath('userData'), 'relay.json')
app.setName('Relay')
if (process.env.RELAY_TEST) app.setPath('userData', path.join(process.env.RELAY_TEST, 'profile')) // tests never touch real settings
let win, tray, link, timer, roamAt = 0, laterAt = 0, saved, hush, live = null, liveAt = 0, greet = false, idle = 0, eye = null
const me = { x: 0, y: 0, to: null, run: false, held: null, move: 'idle', face: 0.35, side: 'right', card: null, n: 0, later: null, since: 0, say: null, act: null, code: null, nudge: null, ring: null, rung: '', note: false }
const shown = new Map(), probe = { busy: screenBusy } // tests swap the probe

const load = () => { try { return JSON.parse(fs.readFileSync(FILE(), 'utf8')) } catch { return {} } }
const save = () => { try { fs.writeFileSync(FILE(), JSON.stringify(saved)) } catch (e) { console.error('Could not save settings:', e.message) } }
const area = () => screen.getDisplayNearestPoint({ x: Math.round(me.x), y: Math.round(me.y - 40) }).workArea
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const place = () => win.setBounds({ x: Math.round(me.x - W / 2), y: Math.round(me.y - H), width: W, height: H })
function tell() {
  const a = area(), now = news()
  win?.webContents.send('state', { move: me.move, face: me.face, side: me.side, card: me.card, n: me.n, glasses: saved.today.glasses, roam: saved.roam, say: me.say, act: me.act, asleep: idle > 300, room: me.card ? [0, 0] : [me.x - a.x, a.x + a.width - me.x],
    look: link?.linked() ? saved.look ?? null : null, linked: !!link?.linked(), chatty: saved.chatty, code: me.code, nudge: me.nudge, ring: me.ring, plan: now?.plan ?? null, trained: !!now?.trainedToday, fresh: !!now })
}
/** What the account last said, unless that was too long ago to still be true. */
const news = () => live && Date.now() - liveAt < 10 * 60000 ? live : null
const act = move => { me.act = { move, n: (me.act?.n ?? 0) + 1 }; tell() }
const later = (min, max) => Date.now() + (min + Math.random() * (max - min)) * 1000
const still = () => { try { return systemPreferences.getAnimationSettings().prefersReducedMotion } catch { return false } }
const away = () => Date.now() < (saved.awayUntil ?? 0)
const paused = () => Date.now() < (saved.pausedUntil ?? 0)

// saved.at is where you left the figure. A card or a missing monitor may shift it for a while, but never overwrites that.
function settle() {
  const a = area(); me.x = clamp(me.x, a.x + 56, a.x + a.width - 56); me.y = clamp(me.y, a.y + (me.card ? H : 176), a.y + a.height)
  me.side = me.x - a.x > a.width - CARD ? 'left' : 'right'
  me.to = null; me.move = 'idle'; me.face = me.side === 'right' ? 0.35 : -0.35
  place(); tell()
}
const keep = () => { saved.at = { x: me.x, y: me.y }; save() }
function restore() { if (me.held) return; me.x = saved.at.x; me.y = saved.at.y; settle() }
function walkTo(x, run = false) {
  const a = area(); me.to = clamp(x, a.x + 60, a.x + a.width - 60); me.run = run
  if (Math.abs(me.to - me.x) < 8) return settle()
  me.face = me.to > me.x ? 1 : -1; me.move = run ? 'run' : 'walk'; tell()
}
function show(kind) {
  if (away()) comeBack()
  if (me.to !== null) keep()
  unsay()
  me.card = kind; me.n++; me.to = null; me.since = Date.now(); if (kind === me.later) me.later = null
  if (!win.isVisible()) win.showInactive()
  settle(); menu()
}
function hide() { if (me.card === 'friend' && me.nudge && shown.get(me.nudge.id)?.n >= (live?.settings.push === 'once' ? 1 : 2)) link.seen(me.nudge.id); me.card = null; roamAt = later(8, 20); restore(); menu() }
/** Right-click: gone for two hours, then back in the same place. No reminders while it is away. */
function goAway() { unsay(); hide(); saved.awayUntil = Date.now() + AWAY; save(); win.setIgnoreMouseEvents(true, { forward: true }); win.hide(); menu() }
function comeBack() { saved.awayUntil = 0; roamAt = later(18, 45); restore(); win.showInactive(); menu() }
/** Walking is off from the moment you place the figure yourself, until you switch it on again. */
function roam(on) { saved.roam = on; roamAt = on ? later(2, 5) : 0; if (!on && me.to !== null) { settle(); keep() } save(); menu(); tell() }

/** A few words that go away by themselves. A card always comes first. */
function say(text) { if (!text || me.card || me.held || away()) return; me.say = text; tell(); clearTimeout(hush); hush = setTimeout(() => { me.say = null; tell() }, 5000) }
function unsay() { clearTimeout(hush); me.say = null }
/** Runs `go` unless a full-screen app or a presentation is in front; then runs `wait` instead. */
async function gate(go, wait = () => { }) { const busy = await probe.busy(); if (busy || !free()) wait(); else go() }
const free = () => !me.card && !me.held && !away() && !paused()

// ---- the account ----
const COLOUR = /^#[0-9a-f]{6}$/i, HEAD = /^data:image\/png;base64,[A-Za-z0-9+/=]{1,40000}$/, words = (v, n) => String(v ?? '').slice(0, n)
const dress = l => l && ['skin', 'hair', 'shirt', 'shorts'].every(k => COLOUR.test(l[k])) ? { v: 1, head: HEAD.test(l.head ?? '') ? l.head : null, skin: l.skin, hair: l.hair, shirt: l.shirt, shorts: l.shorts } : null
function heard(s) {
  const had = JSON.stringify([live, saved.look]); liveAt = Date.now()
  live = { name: words(s.name, 40), day: s.day, trainedToday: !!s.trainedToday, resting: !!s.resting, settings: { tone: s.settings?.tone, push: s.settings?.push }, friends: s.friends.slice(0, 100).map(f => ({ name: words(f.name, 40), trainedToday: !!f.trainedToday })),
    plan: s.plan ? { title: words(s.plan.title, 80), time: words(s.plan.time, 5), with: (s.plan.with ?? []).slice(0, 9).map(w => words(w, 40)) } : null,
    nudge: s.nudge ? { id: words(s.nudge.id, 40), from: words(s.nudge.from, 40), text: words(s.nudge.text, 160) } : null, ring: s.ring ? { kind: s.ring.kind, from: words(s.ring.from, 40), line: words(s.ring.line, 160), at: s.ring.at } : null }
  const look = dress(s.look), chatty = s.settings?.chatty; let write = false
  if (JSON.stringify(look) !== JSON.stringify(saved.look ?? null)) { saved.look = look; write = true }
  if (['quiet', 'some', 'lots'].includes(chatty) && chatty !== saved.chattySeen) { saved.chatty = saved.chattySeen = chatty; write = true } // a change in the app wins over an older one made here
  if (write) save()
  if (had !== JSON.stringify([live, saved.look])) { tell(); menu() }
  if (greet) { greet = false; act('dance'); say(`Hi ${live.name.split(' ')[0]}. I live here now.`) }
  ringing(live.ring); nudged(live.nudge)
}
function ringing(r) {
  const key = r ? r.kind + r.at : ''
  if (!r) { if (me.card === 'ring') hide(); return }
  if (key === me.rung || away() || paused() || me.held || ['menu', 'link', 'ring'].includes(me.card)) return
  me.rung = key
  probe.busy().then(busy => {
    if (busy || me.held || away() || ['menu', 'link'].includes(me.card)) { if (me.rung === key) me.rung = ''; return } // not now: look again at the next news, for as long as it rings
    if (live?.ring?.at !== r.at) return; if (me.card) hide(); me.ring = r; show('ring')
  })
}
function nudged(n) {
  if (!n || !free() || idle >= 120) return
  if (live.trainedToday) return void link.seen(n.id)
  const was = shown.get(n.id) ?? { n: 0, at: 0 }; if (Date.now() < was.at) return
  shown.set(n.id, { n: was.n, at: Date.now() + 60000 })
  gate(() => { shown.set(n.id, { n: was.n + 1, at: Date.now() + 30 * 60000 }); me.nudge = n; show('friend') })
}
/** Taken off the account somewhere else. Says so once, calmly, and goes back to being an unlinked person. */
function gone() { live = null; saved.look = null; saved.chattySeen = null; save(); if (me.card === 'ring' || me.card === 'friend') hide(); me.note = true; tell(); menu(); if (free()) { me.note = false; show('note') } }
/** The first time someone opens Relay it introduces itself with a code. Until they say yes or no, it does so on every start. */
function welcome() { if (!link.linked() && !saved.met && !away() && !me.card) connect() }
function connect() { if (me.card !== 'link') { hide(); show('link') } link.connect() }

let last = Date.now(), beat = 0
function frame() {
  const now = Date.now(), dt = Math.min(0.05, (now - last) / 1000); last = now
  if (me.held) {
    const c = screen.getCursorScreenPoint(), h = me.held; h.far = Math.max(h.far, Math.hypot(c.x - h.x, c.y - h.y)); if (h.far <= 5) return
    me.x = c.x - h.dx; me.y = c.y - h.dy; if (me.move !== 'held') { me.move = 'held'; unsay(); tell() }
    const go = c.x - h.lx; if (Math.abs(go) > 9) { if (Math.sign(go) !== h.dir) { h.turns = now - h.turned < 450 ? h.turns + 1 : 1; h.turned = now } h.dir = Math.sign(go); h.lx = c.x; if (h.turns > 5) h.dizzy = true }
    return place()
  }
  if (now - beat > 120) { beat = now; watch() }
  if (me.to !== null) {
    const d = me.to - me.x, s = (me.run ? RUN : WALK) * dt
    if (Math.abs(d) <= s) { me.x = me.to; roamAt = later(18, 45); settle(); keep() } else { me.x += Math.sign(d) * s; place() }
  } else if (!me.card && saved.roam && !still() && win.isVisible() && now > roamAt) { const a = area(); walkTo(me.x + (Math.random() < 0.5 ? -1 : 1) * (140 + Math.random() * Math.min(520, a.width / 2))) }
}
/** Lets the eyes follow the cursor when it comes near, and lets the person sleep while you are away. */
function watch() {
  if (!win.isVisible()) return
  const was = idle > 300; idle = powerMonitor.getSystemIdleTime(); if (was !== idle > 300) { if (was) act('stretch'); else tell() }
  const c = screen.getCursorScreenPoint(), dx = c.x - me.x, dy = c.y - (me.y - 110), near = Math.hypot(dx, dy) < 380 && !still(), to = v => clamp(Math.round(v / 70) / 2, -1, 1), next = near ? [to(dx), to(dy)] : null
  if (String(next) !== String(eye)) { eye = next; win.webContents.send('eye', eye) }
}
function minute() {
  if (saved.awayUntil && !away()) comeBack()
  if (me.card && !me.held && Date.now() - me.since > (me.card === 'menu' ? 20000 : me.card === 'link' ? 660000 : 180000)) hide() // an ignored card goes away by itself
  if (saved.pausedUntil && !paused()) { saved.pausedUntil = 0; menu() }
  const blocked = !free(), now = new Date(), later10 = k => { me.later = k; laterAt = Date.now() + 10 * 60000 }
  const [s, due] = tick(saved.today, { now, idle: powerMonitor.getSystemIdleTime(), step: STEP, blocked, off: saved.off })
  saved.today = s; save()
  if (blocked) return
  if (me.note) { me.note = false; return show('note') }
  if (due) return gate(() => show(due), () => later10(due))
  if (me.later && Date.now() > laterAt) { const k = me.later; return gate(() => show(k), () => later10(k)) }
  const plan = news()?.plan, [h, m] = (plan?.time ?? '').split(':').map(Number), left = h * 60 + m - now.getHours() * 60 - now.getMinutes(), key = live?.day + plan?.time
  if (left > 0 && left <= 10 && !live.trainedToday && !live.resting && !saved.off?.go && saved.went !== key) { saved.went = key; save(); return gate(() => show('go'), () => later10('go')) }
  const was = saved.talk, [t, line] = talk(was, { now, chatty: saved.chatty, blocked: idle >= 120, live: news(), tone: live?.settings.tone }); saved.talk = t; save()
  if (line) gate(() => say(line), () => { saved.talk = { ...was, day: t.day, next: Date.now() + 5 * 60000 }; save() })
}
function answer(yes) {
  const k = me.card, n = me.nudge
  // Cancel on a shown code is a no. Closing an error isn't.
  if (k === 'link') { if (!yes) { link.cancel(); if (me.code?.text) { saved.met = true; save() } return hide() } return me.code?.text ? link.open('/?link=' + me.code.text) : me.code?.error ? connect() : undefined }
  if (k === 'ring' && yes) link.open('/?answer=1')
  if (k === 'friend' && yes) { link.seen(n.id); link.open('/') }
  if (k === 'today' && yes) { saved.today.glasses++; save(); return tell() }
  if (k === 'water' && yes) saved.today.glasses++
  if ((k === 'stand' || k === 'break') && yes) { saved.today.active = 0; saved.today.asked = false }
  hide()
  if (!yes && ['stand', 'break', 'water', 'leave', 'go'].includes(k)) { me.later = k; laterAt = Date.now() + 10 * 60000 }
}
function chatty(by) { saved.chatty = step(saved.chatty, by); save(); if (saved.chatty === 'quiet') unsay(); menu(); tell() }
function menu() {
  if (!tray || !win || win.isDestroyed()) return
  const calm = still(), set = (k, v) => { saved[k] = v; save(); menu() }
  tray.setContextMenu(Menu.buildFromTemplate([
    away() ? { label: `Bring Relay back now (due ${new Date(saved.awayUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})`, click: comeBack } : { label: 'Hide for 2 hours', click: goAway },
    ...(me.card && !['menu', 'link', 'note', 'ring', 'friend'].includes(me.card) ? [{ label: me.card === 'today' ? 'Add a glass' : 'Done', click: () => answer(true) }, { label: me.card === 'today' ? 'Close' : 'Later', click: () => answer(false) }, { type: 'separator' }] : []),
    { label: "Today's plan", click: () => show('today') },
    { label: calm ? 'Walk around (animations are off in Windows)' : 'Walk around', type: 'checkbox', enabled: !calm, checked: saved.roam && !calm, click: i => roam(i.checked) },
    { label: 'Talking', submenu: [['quiet', 'Never'], ['some', 'Now and then'], ['lots', 'Often']].map(([k, label]) => ({ label, type: 'radio', checked: saved.chatty === k, click: () => chatty(['quiet', 'some', 'lots'].indexOf(k) - ['quiet', 'some', 'lots'].indexOf(saved.chatty)) })) },
    paused() ? { label: 'Resume reminders', click: () => set('pausedUntil', 0) } : { label: 'Pause reminders for an hour', click: () => set('pausedUntil', Date.now() + 3600000) },
    { label: 'Remind me to', submenu: [['stand', 'Stand up'], ['break', 'Take a break'], ['water', 'Drink water'], ['go', 'Get ready to train']].map(([k, label]) => ({ label, type: 'checkbox', checked: !saved.off?.[k], click: i => set('off', { ...saved.off, [k]: !i.checked }) })) },
    { label: 'Preview a reminder', submenu: [{ label: 'Say something', click: () => { hide(); say(talk({ ...saved.talk, next: Date.now(), n: 0, said: [] }, { now: new Date(), chatty: 'some', live: news(), tone: live?.settings.tone })[1]) } }, ...[['stand', 'Stand up'], ['break', 'Take a break'], ['water', 'Drink water'], ['nudge', 'A friend trained (sample)'], ['call', 'A friend asks (sample)'], ['leave', 'Time to leave (sample)']].map(([k, label]) => ({ label, click: () => show(k) }))] },
    { type: 'separator' },
    ...(link.linked() ? [{ label: news() ? `Connected as ${live.name}`.replace(/&/g, '&&') : "Connected. Can't reach Relay right now", enabled: false }, { label: 'Open Relay', click: () => link.open('/') }, { label: 'Disconnect this laptop', click: async () => { await link.unlink(); live = null; saved.look = null; saved.chattySeen = null; save(); if (['ring', 'friend', 'go'].includes(me.card)) hide(); tell(); menu() } }] : [{ label: 'Connect to my account', click: connect }]),
    { label: 'Bring back to the corner', click: () => { const a = screen.getPrimaryDisplay().workArea; me.x = a.x + a.width - 120; me.y = a.y + a.height; me.card = null; keep(); comeBack() } },
    ...(app.isPackaged ? [{ label: 'Start with Windows', type: 'checkbox', checked: app.getLoginItemSettings({ args: ['--login'] }).openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--login'] }) }] : []),
    { type: 'separator' }, { label: 'Quit', click: () => app.quit() },
  ]))
}

if (!process.env.RELAY_TEST && !app.requestSingleInstanceLock()) app.quit()
else app.whenReady().then(() => {
  saved = { roam: true, chatty: 'some', ...load() }; saved.today = { ...fresh(new Date()), ...saved.today }; if (!Number.isFinite(saved.at?.x) || !Number.isFinite(saved.at?.y)) saved.at = null
  if (!process.argv.includes('--login')) saved.awayUntil = 0 // opening Relay yourself always brings it back
  const p = screen.getPrimaryDisplay().workArea; me.x = saved.at?.x ?? p.x + p.width - 130; me.y = saved.at?.y ?? p.y + p.height; saved.at = { x: me.x, y: me.y }
  win = new BrowserWindow({ width: W, height: H, show: false, frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true, title: 'Relay',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false } })
  win.setAlwaysOnTop(true, 'floating'); win.setIgnoreMouseEvents(true, { forward: true })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', e => e.preventDefault())
  ipcMain.on('hit', (_, b) => win.setIgnoreMouseEvents(!b, { forward: true }))
  // `off` is how far a few idle steps had taken the person from the middle of the window when you grabbed them.
  ipcMain.on('grab', (_, off) => { const c = screen.getCursorScreenPoint(); if (me.to !== null) { me.to = null; me.move = 'idle'; keep(); tell() } me.held = { x: c.x, y: c.y, dx: c.x - me.x - clamp(off, -90, 90), dy: c.y - me.y, far: 0, lx: c.x, dir: 0, turns: 0, turned: 0 } })
  ipcMain.on('drop', () => { if (!me.held) return; const { far, dizzy } = me.held; me.held = null; if (far > 5) { keep(); settle(); roam(false); return act(dizzy ? 'dizzy' : 'hop') } if (me.card !== 'link') { if (me.card) hide(); else show('today') } act('hop') }) // a click must not lose the code
  let petted = 0; ipcMain.on('pet', () => { if (me.held || me.card) return; act('pet'); if (saved.chatty !== 'quiet' && Date.now() - petted > 20000) { petted = Date.now(); say(purr(live?.settings.tone)) } })
  ipcMain.on('menu', () => { me.held = null; me.card === 'menu' ? hide() : (hide(), show('menu')) })
  ipcMain.on('pick', (_, k) => { if (k === 'away') goAway(); else if (k === 'roam') { hide(); roam(!saved.roam) } else if (k === 'link') connect(); else if (k === 'open') { hide(); link.open('/') } else if (k === 'less') chatty(-1); else if (k === 'more') chatty(1); else if (k === 'quit') app.quit(); else hide() })
  ipcMain.on('answer', (_, yes) => answer(yes))
  ipcMain.on('ready', () => { restore(); if (!away()) win.showInactive(); menu() })
  link = account({ saved: () => saved, save, quiet: () => me.card !== 'ring' && (away() || paused() || !!me.held || idle >= 120 || ['menu', 'link'].includes(me.card)), on: { news: heard, gone, offline: () => { liveAt = 0; if (me.card === 'ring') hide(); tell(); menu() }, code: c => { me.code = c; if (me.card === 'link') tell() }, linked: () => { greet = true; saved.met = true; if (me.card === 'link') hide(); menu() } } })
  win.loadFile(path.join(__dirname, 'dist', 'desktop.html'))
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 32, height: 32 })); tray.setToolTip('Relay'); menu()
  tray.on('click', () => away() ? comeBack() : show('today'))
  roamAt = later(6, 12); timer = setInterval(frame, 16); link.start().then(() => { tell(); menu(); if (!process.env.RELAY_TEST && !process.argv.includes('--login')) setTimeout(welcome, 1500) }); const slow = setInterval(minute, STEP * 1000)
  win.on('closed', () => { clearInterval(timer); clearInterval(slow); app.exit() }) // nothing may touch the window once it is gone, not even a late answer from the server
  for (const e of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(e, restore)
  app.on('second-instance', () => away() ? comeBack() : show('today'))
  if (process.env.RELAY_TEST) require('./test-run.cjs')({ win, me, show, answer, walkTo, minute, say, link, probe, news, welcome, saved: () => saved, restless: () => { roamAt = 0 } })
})
app.on('window-all-closed', () => app.quit())
