// Talking to the Relay server: getting linked, then asking for news every few seconds. The token never reaches the window.
const { safeStorage, shell } = require('electron')
const os = require('node:os')

// It talks to the live app, whose address is `server` in package.json. Set RELAY_URL to use your own Relay, such as http://localhost:5178.
// It runs all day, so it asks every 15 seconds while you're there and once a minute while you're not. A ring lasts 90 seconds, so neither misses one.
const DEFAULT = require('./package.json').server, POLL = process.env.RELAY_TEST ? 5000 : 15000, CALM = 60000, ASK = 2000, LIVE = 10 * 60000
/** http and https only, and just the server's address: no path, no sign-in details. */
const tidy = u => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) && !x.username && !x.password ? x.origin : null } catch { return null } }

module.exports = function link({ saved, save, quiet, on }) {
  const base = () => tidy(process.env.RELAY_URL) ?? tidy(saved().link?.server) ?? tidy(saved().address) ?? tidy(DEFAULT)
  let token = null, asking = 0, timer, fails = 0
  const call = async (path, { body, auth = true, at = base() } = {}) => {
    const r = await fetch(at + '/api' + path, { method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(8000), headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(auth && token ? { authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) })
    return { status: r.status, json: await r.json().catch(() => null) }
  }
  // The token only ever goes to the server that gave it.
  async function read() { const l = saved().link; if (!l || l.server !== base()) return null; try { return (await safeStorage.decryptStringAsync(Buffer.from(l.token, 'base64'))).result } catch { return null } }
  /** If Windows can't encrypt it, the token is only kept until Relay closes. */
  async function keep(t, server) { token = t; saved().link = null; try { const box = await safeStorage.encryptStringAsync(t); if (token === t) saved().link = { server, token: box.toString('base64') } } catch { /* stays in memory */ } save() }
  function forget() { token = null; saved().link = null; save(); clearTimeout(timer) }

  async function poll() {
    clearTimeout(timer); if (!token) return
    const mine = token, calm = quiet()
    try {
      const r = await call('/device/state' + (calm ? '?quiet' : '')); if (mine !== token) return
      if (r.status === 401) { forget(); return on.gone() }
      if (r.status !== 200 || !Array.isArray(r.json?.friends)) throw new Error('HTTP ' + r.status)
      fails = 0; on.news(r.json)
    } catch { if (mine !== token) return; if (++fails === 2) on.offline() }
    if (mine === token) timer = setTimeout(poll, calm || fails > 4 ? CALM : POLL)
  }
  /** Gets a code, opens the browser on it, and waits for a yes. */
  async function connect() {
    const mine = ++asking, server = base(); on.code({ text: null })
    let start; try { start = await call('/device/start', { body: { label: os.hostname().slice(0, 40) }, auth: false, at: server }) } catch { start = null }
    if (mine !== asking) return
    if (start?.status !== 200 || !/^[A-Z0-9-]{6,12}$/.test(start.json?.code)) return on.code({ error: start?.status === 429 ? 'Too many tries. Wait 10 minutes.' : "Can't reach Relay. Check that it's running, then try again." })
    const { code, secret } = start.json, till = Date.now() + LIVE; on.code({ text: code }); open('/?link=' + code)
    while (mine === asking && Date.now() < till) {
      await new Promise(r => setTimeout(r, ASK)); if (mine !== asking) return
      let r; try { r = await call('/device/claim', { body: { secret }, auth: false, at: server }) } catch { continue }
      if (mine !== asking) { if (r.json?.token) { const t = token; token = r.json.token; await call('/device/unlink', { body: {}, at: server }).catch(() => { }); token = t } return } // cancelled just as it was approved
      if (r.status === 200 && r.json?.token) { asking++; fails = 0; await keep(r.json.token, server); on.linked(); return poll() }
      if (r.status === 410) break
    }
    if (mine === asking) { asking++; on.code({ error: 'That code ran out. Try again when you have a minute.' }) }
  }
  /** Opens a page of this server in the browser, and nothing else. */
  function open(path = '/') { const u = new URL(path, base()); if (u.origin === base()) shell.openExternal(u.href) }
  return {
    async start() { token = await read(); if (token) poll() }, connect, open, poll,
    cancel() { asking++ }, linked: () => !!token, server: base,
    async unlink() { const t = token; if (t) await call('/device/unlink', { body: {} }).catch(() => { }); if (t === token) forget() },
    seen: nudge => call(`/device/nudges/${encodeURIComponent(nudge)}/seen`, { body: {} }).catch(() => { }),
  }
}
module.exports.tidy = tidy
