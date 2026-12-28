// What the person says, and how often. Pure, so it can be tested without a window.
const GAP = { some: [25, 40], lots: [10, 18] }, CAP = { quiet: 0, some: 8, lots: 20 } // minutes between lines, and lines a day
const LEVELS = ['quiet', 'some', 'lots'], MINUTE = 60000

// Each line has a straight, a friendly and a savage version. {f} is a friend, {p} the plan, {t} its time.
// Jokes are about chairs, excuses and socks. Never about anyone's body or weight.
const LINES = {
  friend: [
    ['{f} trained today.', '{f} trained today. Go on, your turn.', "{f} trained. You're standing next to a chair."],
    ['{f} is done for today.', '{f} is done and feeling great about it.', "{f} is done. {f} will mention it. A lot."],
    ['{f} already logged a workout.', '{f} already logged one. Catch up?', '{f} already logged one. I saw you open another tab.'],
  ],
  all: [["Everyone but you trained today.", 'All your friends trained. Finish the set?', "Everyone trained. It's you and the chair now."]],
  plan: [
    ['{p} at {t}.', '{p} at {t}. I packed imaginary snacks.', '{p} at {t}. Your excuses can come and watch.'],
    ['Your plan today: {p}.', '{p} today. Good choice, past you.', "{p} today. Past you promised. I have it in writing."],
  ],
  done: [
    ['You trained today. Good.', 'You trained today. I told the taskbar.', "You trained. Annoying. I had jokes ready."],
    ["Today's workout is logged.", "Workout logged. Now rest, that's part of it.", 'Workout logged. You may now be smug for one hour.'],
  ],
  any: [
    ['Roll your shoulders back.', 'Shoulders down, please. You are not a coat hanger.', "Your shoulders are visiting your ears again."],
    ['Look at something far away.', 'Look out of a window. Report back.', 'Blink. The spreadsheet will wait.'],
    ['Unclench your jaw.', 'Unclench your jaw. That email is over.', 'That email did not deserve your jaw muscles.'],
    ['Stretch your wrists.', 'Shake your hands out. Like a wet dog, but at work.', 'Your mouse has had a longer workout than you.'],
    ['One minute of walking counts.', 'A lap to the kitchen counts. I checked.', 'The kitchen is 20 steps away. Bold. Go.'],
    ['Straighten your back.', 'Back straight. We are not prawns.', 'Lovely prawn impression. Sit up.'],
    ["I've been doing squats down here.", 'I did 40 squats while you scrolled.', 'I did 40 squats while you read one message.'],
    ['Take a slow breath.', 'Breathe in. Breathe out. Nice, free gym.', 'Breathe. No, properly. There we go.'],
    ['Fill your bottle.', 'Is that bottle empty, or are you two just friends?', 'Your bottle is decorative at this point.'],
    ['Small effort still counts.', 'Tiny workouts are still workouts. Look at me.', "I'm 56 pixels tall and I still showed up."],
    ['Stand for the next call.', 'Take the next call standing. Look important.', 'Stand for the next call. Nobody will miss the slouch.'],
    ['Your gym shoes are ready.', 'Your gym shoes miss you. They told me.', 'Your gym shoes are filing a missing person report.'],
  ],
  pet: [['Hello.', 'That tickles. Again.', 'Hands off the hair. Fine, once more.'], ['Hi there.', 'Best part of my day.', "I'm working here. Continue."], ['Nice to see you.', 'You found my good side.', 'You could be petting a dumbbell.']],
}
const day = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
const first = n => { const w = String(n).trim().split(/\s+/)[0]; return w.length > 14 ? w.slice(0, 13) + '…' : w }
const clock = t => /^\d\d:\d\d$/.test(t) ? `${+t.slice(0, 2) % 12 || 12}:${t.slice(3)}` : ''
const fresh = now => ({ day: day(now), n: 0, said: [], next: 0 })

/** Everything that would be true to say right now. `live` is what the account last sent, or null. */
function options(live, tone) {
  const at = Math.max(0, ['straight', 'friendly', 'savage'].indexOf(tone)), out = [], add = (kind, weight, fill = {}) => LINES[kind].forEach((l, i) => out.push({ id: kind + i + (fill.f ?? ''), weight, text: l[at].replace(/\{(\w)\}/g, (_, k) => fill[k] ?? '') }))
  add('any', 1)
  if (!live) return out
  const did = live.friends.filter(f => f.trainedToday)
  if (live.trainedToday) add('done', 2)
  else if (!live.resting) { // "not today" means no pushing until tomorrow
    for (const f of did) add('friend', 4 / did.length, { f: first(f.name) })
    if (did.length > 1 && did.length === live.friends.length) add('all', 4)
    if (live.plan && clock(live.plan.time)) add('plan', 3, { p: live.plan.title, t: clock(live.plan.time) })
  }
  return out
}
function choose(list, said, rand) {
  const o = list.filter(l => !said.includes(l.id) && l.text.length <= 90); let n = rand() * o.reduce((s, l) => s + l.weight, 0)
  return o.find(l => (n -= l.weight) < 0) ?? o.at(-1) ?? null
}
/**
 * Call it often. Returns the next state and a line, or null. `blocked` means now is not the time: the line waits.
 * No line comes back the same day.
 */
function talk(s, { now, chatty, blocked, live = null, tone = 'friendly', rand = Math.random }) {
  if (!s || s.day !== day(now)) s = { ...fresh(now), next: s?.next ?? 0 }
  const gap = GAP[chatty]; if (!gap) return [{ ...s, next: 0 }, null]
  const soon = (a, b) => +now + (a + rand() * (b - a)) * MINUTE
  if (!s.next || s.next - now > gap[1] * MINUTE) return [{ ...s, next: soon(...gap) }, null]
  if (now < s.next || s.n >= CAP[chatty]) return [s, null]
  if (now - s.next > 10 * MINUTE) return [{ ...s, next: soon(2, 6) }, null] // you were away: let you settle in first
  if (blocked) return [s, null]
  const l = choose(options(live, tone), s.said, rand)
  return [{ ...s, n: s.n + (l ? 1 : 0), said: l ? [...s.said, l.id] : s.said, next: soon(...gap) }, l && l.text]
}
/** A small answer to being petted. */
const purr = (tone, rand = Math.random) => { const o = LINES.pet[Math.floor(rand() * LINES.pet.length)]; return o[Math.max(0, ['straight', 'friendly', 'savage'].indexOf(tone))] }
/** One step quieter or louder. */
const step = (chatty, by) => LEVELS[Math.max(0, Math.min(2, LEVELS.indexOf(chatty) + by))]
module.exports = { talk, purr, step, options, clock, first, CAP, GAP, LINES }
