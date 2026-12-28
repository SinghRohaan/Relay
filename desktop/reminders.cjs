// When to remind. Pure, so it can be tested without a window.
const DAY = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
const fresh = now => ({ day: DAY(now), at: 0, active: 0, asked: false, stood: 0, breaks: 0, water: [], glasses: 0 })
const WATER = [11 * 60, 15 * 60 + 30], AWAY = 300

/**
 * Call every `step` seconds. Returns the next state and which reminder, if any, is due.
 * `blocked` means nothing can be shown right now: sitting time still counts, and a due reminder waits.
 */
function tick(s, { now, idle, step, blocked = false, off = {} }) {
  if (!s || s.day !== DAY(now)) s = fresh(now)
  // A long gap between ticks means the laptop slept or Relay was closed.
  const away = idle >= AWAY || (s.at && now - s.at >= AWAY * 1000)
  s = { ...s, at: +now, active: away ? 0 : idle < 120 ? s.active + step : s.active, asked: away ? false : s.asked }
  if (idle >= 120 || blocked) return [s, null]
  const min = now.getHours() * 60 + now.getMinutes(), due = WATER.find(m => min >= m && min < m + 90 && !s.water.includes(m))
  if (due !== undefined && !off.water) return [{ ...s, water: [...s.water, due] }, 'water']
  if (s.active >= 6000) { const give = s.breaks < 2 && !off.break; return [{ ...s, active: 0, asked: false, breaks: s.breaks + (give ? 1 : 0) }, give ? 'break' : null] }
  if (s.active >= 3000 && !s.asked && s.stood < 3 && !off.stand) return [{ ...s, asked: true, stood: s.stood + 1 }, 'stand']
  return [s, null]
}
module.exports = { tick, fresh }
