// RELAY_TEST=<folder>: drives the real window, checks where it goes, saves pictures of it, and quits.
// It also starts the real server on RELAY_TEST_PORT (5210) with its data in that folder, and links to it.
const fs = require('node:fs'), path = require('node:path'), { ipcMain, screen, shell, powerMonitor } = require('electron'), { spawn } = require('node:child_process'), { createHash } = require('node:crypto')
module.exports = async ({ win, me, show, answer, walkTo, minute, say, link, probe, news, welcome, saved, restless }) => {
  const realBusy = probe.busy; let busy = false; probe.busy = async () => busy; powerMonitor.getSystemIdleTime = () => 0
  const page = js => win.webContents.executeJavaScript(js), bubble = () => page("document.querySelector('.buddy-say')?.innerText ?? null"), cardText = () => page("document.querySelector('.buddy-card')?.innerText.replace(/\\n+/g,' / ') ?? null"), steps = () => page("(r=>r.left+r.width/2-310)(document.querySelector('.buddy-fig').getBoundingClientRect())")
  const until = async (f, ms = 9000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await f(); if (v) return v; await wait(120) } return null }
  const out = process.env.RELAY_TEST, log = [], wait = ms => new Promise(r => setTimeout(r, ms)), ok = (n, b, x = '') => log.push(`${b ? 'ok  ' : 'FAIL'} ${n} ${x}`)
  const shot = async n => fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG())
  win.webContents.on('console-message', e => log.push('console: ' + e.message)); win.webContents.on('render-process-gone', (_, d) => log.push('gone: ' + d.reason))
  process.on('uncaughtException', e => { fs.appendFileSync(path.join(out, 'log.txt'), '\nFAIL crashed: ' + e.stack.replace(/\n+/g, ' ')); process.exit(1) }) // a line in the log, not a box waiting for a click
  try {
    await wait(2500); saved().roam = false
    const a = screen.getPrimaryDisplay().workArea, b0 = win.getBounds()
    ok('visible, on top, out of the taskbar way', win.isVisible() && win.isAlwaysOnTop() && !win.isFocusable()); ok('stands on the taskbar', b0.y + b0.height === a.y + a.height, JSON.stringify(b0))
    await shot('idle')
    const x0 = me.x; walkTo(x0 - 160); await wait(900); await shot('walk'); ok('walks', me.x < x0 - 30 && win.getBounds().x < b0.x - 30, `${x0} to ${Math.round(me.x)}`); await wait(2200); ok('stops', me.to === null && me.move === 'idle')
    for (const k of ['stand', 'break', 'water', 'call', 'leave']) { show(k); await wait(1100); await shot(k); const t = await win.webContents.executeJavaScript("document.querySelector('.buddy-card')?.innerText"); ok('shows ' + k, !!t, JSON.stringify(t)); answer(true); await wait(120) }
    { // Drag: a real press on the figure inside the window, with a pretend cursor so your mouse is left alone.
      const real = screen.getCursorScreenPoint, x0 = me.x, y0 = me.y; let c = { x: Math.round(me.x), y: Math.round(me.y - 80) }; screen.getCursorScreenPoint = () => c
      win.webContents.sendInputEvent({ type: 'mouseDown', x: 310, y: 152, button: 'left', clickCount: 1 }); await wait(150); ok('press picks it up', !!me.held)
      for (let i = 0; i < 20; i++) { c = { x: c.x - 15, y: c.y - 12 }; await wait(16) } await wait(60); await shot('held'); ok('follows the pointer', Math.abs(me.x - x0 + 300) < 3 && Math.abs(me.y - y0 + 240) < 3, Math.round(me.x - x0) + ', ' + Math.round(me.y - y0))
      win.webContents.sendInputEvent({ type: 'mouseUp', x: 310, y: 152, button: 'left', clickCount: 1 }); await wait(200); ok('stays where it is dropped', !me.held && Math.abs(me.y - y0 + 240) < 3)
      win.webContents.sendInputEvent({ type: 'mouseDown', x: 310, y: 152, button: 'left', clickCount: 1 }); await wait(100); win.webContents.sendInputEvent({ type: 'mouseUp', x: 310, y: 152, button: 'left', clickCount: 1 }); await wait(200); ok('a click opens today', me.card === 'today'); answer(false); screen.getCursorScreenPoint = real
    }
    { // Placed by hand: it must not wander, even when a walk is overdue. The walk switch brings that back.
      ok('dropping it turns walking off', saved().roam === false); const p = [me.x, me.y]; restless(); await wait(1500); ok('stays where you put it', me.x === p[0] && me.y === p[1] && me.to === null)
      show('stand'); await wait(200); ok('a reminder does not move it', me.x === p[0]); answer(true); ok('still there after the reminder', me.x === p[0] && me.y === p[1])
      { const real = screen.getDisplayNearestPoint; screen.getDisplayNearestPoint = () => ({ workArea: { x: 0, y: 0, width: 640, height: 400 } }); screen.emit('display-removed'); const moved = me.x <= 640 && me.y <= 400
        screen.getDisplayNearestPoint = real; screen.emit('display-added'); ok('a monitor going away and coming back leaves it where you put it', moved && me.x === p[0] && me.y === p[1])
        const file = JSON.parse(fs.readFileSync(path.join(out, 'profile', 'relay.json'), 'utf8')); ok('a restart would find the same place', file.at.x === p[0] && file.at.y === p[1] && file.roam === false) }
      const click = async t => { const r = await win.webContents.executeJavaScript(`(()=>{const b=[...document.querySelectorAll('.buddy-menu button')].find(x=>x.textContent.includes('${t}'));if(!b)return null;const r=b.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); if (!r) return ok('menu has ' + t, false); for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: Math.round(r[0]), y: Math.round(r[1]), button: 'left', clickCount: 1 }); await wait(200) }
      const right = async () => { for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: 310, y: 152, button: 'right', clickCount: 1 }); await wait(700) }
      await right(); await shot('menu'); ok('right-click opens the menu', me.card === 'menu' && !me.held, await win.webContents.executeJavaScript("document.querySelector('.buddy-menu')?.innerText.replace(/\\n+/g,' / ')"))
      await click('Hide for 2 hours'); ok('hides', !win.isVisible(), `for ${((saved().awayUntil - Date.now()) / 3600000).toFixed(2)} hours`); minute(); ok('stays hidden', !win.isVisible())
      saved().awayUntil = Date.now() - 1; minute(); ok('comes back in the same place', win.isVisible() && me.x === p[0] && me.y === p[1])
      await right(); await click('Walk around again'); restless(); await wait(700); ok('walks again when asked', saved().roam && me.x !== p[0]); saved().roam = false; me.to = null
    }
    me.x = a.x + a.width - 60; show('water'); await wait(600); ok('card opens on the left near the right edge', me.side === 'left'); await shot('right-edge')
    const g = saved().today.glasses; answer(true); ok('counts a glass', saved().today.glasses === g + 1)
    me.y = a.y + 10; me.x = a.x + 500; show('today'); await wait(500); ok('card fits at the top edge', win.getBounds().y >= a.y && await win.webContents.executeJavaScript("document.querySelector('.buddy-card').getBoundingClientRect().top >= 0")); await shot('top-edge'); answer(false)
    show('stand'); answer(false); show('today'); ok('looking at today keeps a snoozed reminder', me.later === 'stand'); answer(false)
    me.y = a.y + 300; me.x = a.x + 500; show('today'); await wait(700); await shot('today'); ok('can live anywhere', Math.abs(win.getBounds().y - (a.y + 300 - 232)) < 2, JSON.stringify(win.getBounds())); answer(false)
    { const b = win.getBounds(); ok('size does not drift', Math.abs(b.width - 620) < 3 && Math.abs(b.height - 232) < 3, b.width + ' x ' + b.height) }
    await life(); await words(); await account()
  } catch (e) { log.push('FAIL ' + e.stack) }
  /** Over a minute of being left alone: something moves, and the window never does. */
  async function life() {
    saved().roam = false; saved().chatty = 'quiet'; await wait(400); const at = [me.x, me.y], kept = JSON.stringify(saved().at), box = JSON.stringify(win.getBounds()), looks = new Set(), away = []; let moved = false
    for (const end = Date.now() + Number(process.env.RELAY_TEST_LIFE ?? 75000); Date.now() < end;) { looks.add(createHash('md5').update((await win.webContents.capturePage()).toBitmap()).digest('hex')); away.push(Math.abs(await steps())); if (JSON.stringify(win.getBounds()) !== box) moved = true; await wait(350) }
    ok('left alone, he keeps changing', looks.size > 12, looks.size + ' different pictures in ' + away.length + ', furthest step ' + Math.round(Math.max(...away)) + ' px')
    ok('a few steps always end back on the spot', !!await until(async () => await steps() === 0, 20000) && Math.max(...away) <= 67); ok('his place never changed', !moved && me.x === at[0] && me.y === at[1] && JSON.stringify(saved().at) === kept)
    { const real = screen.getCursorScreenPoint, eyes = []; win.webContents.on('console-message', () => { }); const send = win.webContents.send.bind(win.webContents); win.webContents.send = (c, v) => { if (c === 'eye') eyes.push(v); send(c, v) }
      screen.getCursorScreenPoint = () => ({ x: Math.round(me.x + 200), y: Math.round(me.y - 110) }); await wait(400); screen.getCursorScreenPoint = () => ({ x: Math.round(me.x + 2000), y: 0 }); await wait(400); screen.getCursorScreenPoint = real; win.webContents.send = send
      ok('looks at a cursor that comes close, then looks away', eyes.some(e => e?.[0] === 1) && eyes.some(e => e === null), JSON.stringify(eyes)) }
    { const n = me.act?.n ?? 0; for (let i = 0; i < 14; i++) { win.webContents.sendInputEvent({ type: 'mouseMove', x: i % 2 ? 330 : 290, y: 140 }); await wait(45) } await wait(300); ok('likes being petted', me.act?.move === 'pet' && me.act.n > n); await shot('pet') }
    { const real = screen.getCursorScreenPoint; let c = { x: Math.round(me.x), y: Math.round(me.y - 80) }; screen.getCursorScreenPoint = () => c; win.webContents.sendInputEvent({ type: 'mouseDown', x: 310, y: 152, button: 'left', clickCount: 1 }); await wait(120); for (let i = 0; i < 18; i++) { c = { x: c.x + (i % 2 ? 60 : -60), y: c.y }; await wait(70) }
      win.webContents.sendInputEvent({ type: 'mouseUp', x: 310, y: 152, button: 'left', clickCount: 1 }); await wait(700); ok('dizzy after a good shake', me.act?.move === 'dizzy'); await shot('dizzy'); screen.getCursorScreenPoint = real }
  }
  async function words() {
    saved().chatty = 'some'; await wait(3500); say('Your mouse has had a longer workout than you.'); await wait(700); ok('says something', (await bubble())?.includes('mouse')); await shot('says'); ok('the words have no buttons', await page("!document.querySelector('.buddy-say button')")); await wait(4800); ok('and stops after about five seconds', await bubble() === null)
    const overdue = () => { saved().talk = { ...saved().talk, next: Date.now() - 1000 } }
    minute(); overdue(); minute(); const first = await until(bubble, 1500); ok('talks by itself when it is time', !!first, JSON.stringify(first)); show('stand'); await wait(500); ok('a card beats the words', await bubble() === null && !!await cardText()); say('Not now'); await wait(200); ok('no words while a card is open', await bubble() === null); answer(true); await wait(200)
    busy = true; overdue(); minute(); await wait(500); ok('silent while something is full screen', await bubble() === null && saved().talk.next > Date.now() + 200000); busy = false
    saved().chatty = 'quiet'; for (let i = 0; i < 5; i++) { overdue(); minute() } await wait(500); ok('quiet means quiet', await bubble() === null)
    { const t = Date.now(), b = await realBusy(); ok('can ask Windows about full screen', typeof b === 'boolean', b + ' in ' + (Date.now() - t) + ' ms') }
  }
  async function account() {
    const port = process.env.RELAY_TEST_PORT ?? '5210', base = 'http://localhost:' + port, root = process.env.RELAY_ROOT ?? path.join(__dirname, '..'), opened = []; shell.openExternal = async u => { opened.push(u) }; process.env.RELAY_URL = base
    const start = () => spawn('node', ['--no-warnings', 'server/index.ts'], { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, PORT: port, RELAY_DATA: path.join(out, 'data') }, stdio: 'ignore', windowsHide: true }); let server = start()
    const http = async (p, b, h = {}, method) => { const r = await fetch(base + '/api' + p, { method: method ?? (b ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...h }, body: b && JSON.stringify(b) }); return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], json: await r.json() } }
    const click = async t => { const r = await page(`(()=>{const b=[...document.querySelectorAll('.buddy-card button')].find(x=>x.textContent.includes(${JSON.stringify(t)}));if(!b)return null;const r=b.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); if (!r) return ok('has a button ' + t, false); for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, x: Math.round(r[0]), y: Math.round(r[1]), button: 'left', clickCount: 1 }); await wait(250) }
    try {
      ok('the real server starts', !!await until(() => http('/health').then(r => r.status === 200, () => false), 15000))
      const join = async name => { const u = await http('/register', { name, username: name.toLowerCase() + Date.now() % 1e7, password: 'long enough 1' }); return { cookie: u.cookie } }, rohaan = await join('Rohaan'), arjun = await join('Arjun')
      await http('/friends', { code: (await http('/invites', {}, rohaan)).json.code }, arjun)
      const shirt = '#ef5a4c'; ok('a look is saved', (await http('/look', { v: 1, head: null, skin: '#8f5836', hair: '#17120f', shirt, shorts: '#27406e' }, arjun, 'PUT')).status === 200)
      const shown = () => page("document.querySelector('.buddy-code')?.innerText"); delete saved().met; if (me.card) answer(false); await wait(200); welcome(); const hello = await until(shown); ok('the first start shows a code by itself', /^[A-Z2-9]{4}-/.test(hello), hello); await wait(300); await shot('first-start')
      ipcMain.emit('grab', {}, 0); await wait(60); ipcMain.emit('drop', {}); await wait(400); ok('clicking the person keeps the code', me.card === 'link' && await shown() === hello); await click('Cancel'); ok('Cancel closes it, and is remembered', me.card === null && saved().met === true); welcome(); await wait(300); ok('and it does not ask again', me.card === null)
      show('menu'); await wait(500); await shot('menu-unlinked'); await click('Connect to my account')
      const code = await until(() => page("document.querySelector('.buddy-code')?.innerText")); ok('shows a code', /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), code); await wait(450); await shot('code'); ok('opens the page for that code, on this server only', opened.at(-1) === base + '/?link=' + code, opened.at(-1))
      ok('nothing is linked before the yes', !link.linked()); ok('the page knows it is not connected yet', (await http('/links/' + code + '/taken', undefined, arjun)).json.taken === false); ok('the page sees this laptop', !!(await http('/links/' + code, undefined, arjun)).json.label); await http('/links/' + code, {}, arjun)
      ok('links after the yes', !!await until(() => link.linked() && news())); ok('says hello by name', (await until(bubble, 2500))?.includes('Arjun')); await wait(500); await shot('linked'); ok('wears the look from the account', saved().look?.shirt === shirt)
      const pic = (await win.webContents.capturePage()).toBitmap(); let red = 0; for (let i = 0; i < pic.length; i += 4) if (Math.abs(pic[i + 2] - 0xef) < 9 && Math.abs(pic[i + 1] - 0x5a) < 9 && Math.abs(pic[i] - 0x4c) < 9) red++; ok('and it shows on screen', red > 300, red + ' shirt pixels')
      const file = fs.readFileSync(path.join(out, 'profile', 'relay.json'), 'utf8'); ok('the token is stored encrypted', !!JSON.parse(file).link?.token && Buffer.from(JSON.parse(file).link.token, 'base64').subarray(0, 3).toString() === 'v10' || Buffer.from(JSON.parse(file).link?.token ?? '', 'base64').length > 80)
      await wait(5200); const lift = [{ name: 'Bench press', sets: [{ kg: 60, reps: 8 }] }]; await http('/workouts', { title: 'Chest', mins: 40, lifts: lift, shared: true }, rohaan)
      const nudge = await until(async () => me.card === 'friend' && cardText(), 14000); ok('a real nudge arrives', nudge?.includes('Rohaan') && !nudge.includes('Sample'), nudge); await wait(500); await shot('nudge'); await click("I'm in"); ok("I'm in opens the app", opened.at(-1) === base + '/' && me.card === null); await wait(5600); ok('and it does not come back', (await http('/state', undefined, arjun)).json.nudges.length === 0 && me.card === null)
      busy = true; const now = new Date(), soon = Math.min(now.getHours() * 60 + now.getMinutes() + 25, 1438), hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), us = (await http('/state', undefined, rohaan)).json.friends[0].id
      const meet = await http('/meets', { friends: [us], from: hm(soon), to: '23:59', title: 'Legs' }, rohaan); ok('a friend asks', meet.status === 200, JSON.stringify(meet.json).slice(0, 90)); await until(() => news()?.ring, 12000); await wait(5600); ok('no ring over something full screen', !!news()?.ring && me.card === null); busy = false
      const ring = await until(async () => me.card === 'ring' && cardText(), 12000); ok('it rings here', ring?.includes('Rohaan'), ring); await wait(500); await shot('ring'); await click('Answer'); ok('answering opens the call', opened.at(-1) === base + '/?answer=1' && me.card === null); await wait(5600); ok('one ring, one card', me.card === null)
      show('today'); await wait(500); ok('today is real', !(await cardText()).includes('Sample'), await cardText()); await shot('today-linked'); answer(false)
      server.kill(); await wait(12500); ok('the server going away is calm', me.card === null && link.linked() && saved().look?.shirt === shirt); show('today'); await wait(400); ok('and today says so', (await cardText()).includes("Can't reach")); answer(false)
      server = start(); ok('picks up again by itself', !!await until(() => news(), 45000))
      const [d] = (await http('/state', undefined, arjun)).json.devices; ok('the app lists this laptop', !!d?.label); await http('/devices/' + d.id, undefined, arjun, 'DELETE')
      const bye = await until(async () => me.card === 'note' && cardText(), 12000); ok('removed from the account: one calm message', bye?.includes('disconnected'), bye); await wait(500); await shot('removed'); answer(true); await wait(6000); ok('unlinked again, and only told once', me.card === null && !link.linked() && !saved().link && !saved().look)
      show('nudge'); await wait(200); ok('samples say Sample when unlinked', (await cardText()).includes('Sample')); answer(false)
      server.kill(); await wait(400); show('link'); await link.connect(); await wait(300); ok('no server: says so in the card', (await cardText()).includes("Can't reach Relay"), await cardText()); await shot('no-server'); delete saved().met; answer(false); ok('closing that error is not a no', !saved().met)
    } finally { server.kill() }
  }
  fs.writeFileSync(path.join(out, 'log.txt'), log.join('\n'))
  win.on('closed', () => { for (const end = Date.now() + 150; Date.now() < end;); }) // a busy computer: the next frame is already due when the window goes, and must not touch it
  require('electron').app.quit()
}
