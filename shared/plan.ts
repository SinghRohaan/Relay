// Today's workout and every answer about the log, worked out from what this person logged and told Relay. Pure, and nothing is estimated.
import type { Lift, Muscle, Profile, SetRow, State, Workout } from './api.ts'
import { byName, EXERCISES, type Equipment, type Exercise, type Joint } from './exercises.ts'

const DAY = 86400000
/** An empty weight means Relay has never seen this lift, so the person fills it in. */
export type PlanSet = { kg: number | ''; reps: number }
export type PlanLift = { name: string; muscle: Muscle; sets: PlanSet[]; why: string; last: { day: string; sets: SetRow[] } | null }
export type Plan = { title: string; muscles: Muscle[]; lifts: PlanLift[]; short: boolean; cut: string[]; hurts: string[] }

const span = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
/** Monday = 0 */
export const weekday = (day: string) => (new Date(day).getUTCDay() + 6) % 7
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** today, yesterday, on Tuesday, on 12 December, on 3 May 2025 */
export function ago(day: string, today: string) {
  const n = span(day, today), d = new Date(day)
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 7 ? 'on ' + NAMES[weekday(day)] : `on ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${day.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + day.slice(0, 4)}`
}
/** The same, to stand on its own: Today, Yesterday, Tuesday, 12 December */
export const when = (day: string, today: string) => { const t = ago(day, today).replace(/^on /, ''); return t[0].toUpperCase() + t.slice(1) }
export const list = (x: string[]) => x.length < 2 ? x.join('') : x.slice(0, -1).join(', ') + ' and ' + x.at(-1)
export const best = (sets: SetRow[]) => sets.reduce((a, b) => b.kg > a.kg || (b.kg === a.kg && b.reps > a.reps) ? b : a)
export const showSet = (s: SetRow) => s.kg ? `${s.kg} kg × ${s.reps}` : `${s.reps} reps`
/** 60 kg × 8, 8, 7, or 60 × 8, 62.5 × 6 kg when the weight changed */
export const showSets = (sets: SetRow[]) => sets.every(s => s.kg === sets[0].kg) ? (sets[0].kg ? `${sets[0].kg} kg × ` : '') + sets.map(s => s.reps).join(', ') + (sets[0].kg ? '' : ' reps') : sets.map(s => `${s.kg} × ${s.reps}`).join(', ') + ' kg'

/** Every time someone did this lift, newest first. */
export const past = (mine: Workout[], name: string) => mine.flatMap(w => { const sets = w.lifts.filter(l => l.name === name).flatMap(l => l.sets); return sets.length ? [{ day: w.day, at: w.at, sets }] : [] }).sort((a, b) => b.at - a.at)
/** Every lift someone logged with its latest sets, newest first. */
export const byLift = (mine: Workout[]) => { const m = new Map<string, { day: string; sets: SetRow[] }>(); for (const w of [...mine].sort((a, b) => b.at - a.at)) for (const l of w.lifts) if (!m.has(l.name)) m.set(l.name, { day: w.day, sets: past([w], l.name)[0].sets }); return [...m] }
/** The last day each muscle was trained. Exercises Relay doesn't know can't count here. */
export function lastTrained(mine: Workout[]) { const m = new Map<Muscle, string>(); for (const w of mine) for (const l of w.lifts) { const x = byName(l.name)?.muscle; if (x && (m.get(x) ?? '') < w.day) m.set(x, w.day) } return m }

const KIT: Record<Profile['kit'], Equipment[]> = { gym: ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight'], dumbbells: ['Dumbbell', 'Bodyweight'], none: ['Bodyweight'] }
type Who = Pick<Profile, 'goal' | 'experience' | 'kit' | 'hurts'>
/** Reps to work in: the heavier end for strength, the lighter end for losing or staying, all of it for gaining. */
const reps = (e: Exercise, goal: Profile['goal']): [number, number] => { const mid = Math.round((e.lo + e.hi) / 2); return goal === 'stronger' ? [e.lo, mid] : goal === 'gain' ? [e.lo, e.hi] : [mid, e.hi] }

/** What to aim for next on a lift. One more rep a set until every set reaches the top, then the next weight up. */
export function next(name: string, mine: Workout[], p: Who, day: string, n?: number): { sets: PlanSet[]; why: string } {
  const e = byName(name), last = past(mine, name)[0], count = n ?? last?.sets.length ?? 3
  if (!last) { const [a, b] = e ? reps(e, p.goal) : [10, 10]; return { sets: Array.from({ length: count }, () => ({ kg: '', reps: Math.round((a + b) / 2) })), why: e && e.equipment === 'Bodyweight' ? 'First time logging this.' : 'First time logging this. Pick a weight you control for every rep.' } }
  const from = Array.from({ length: count }, (_, i) => last.sets[Math.min(i, last.sets.length - 1)])
  const same = from.map(s => ({ kg: s.kg || '' as const, reps: s.reps })), rest = span(last.day, day)
  if (!e) return { sets: same, why: 'The same as last time.' }
  if (rest > 21) return { sets: same, why: `Last done ${ago(last.day, day)}, so start where you left off.` }
  const free = e.equipment === 'Bodyweight', [a, b] = reps(e, p.goal), kg = best(last.sets).kg
  const top = b + (!free && kg && e.step / kg > 0.1 ? 2 : 0) // a small weight makes a big jump, so earn it with two more reps
  if (last.sets.every(s => s.reps >= top) && last.sets.every(s => s.kg > 0) && !free) return { sets: from.map(s => ({ kg: s.kg + e.step, reps: a })), why: `You got ${top} or more on every set, so go up ${e.step} kg.` }
  if (last.sets.every(s => s.reps >= top)) return { sets: same, why: 'You reached the top of the range. Keep it there and slow each rep down.' }
  return { sets: same.map(s => ({ ...s, reps: s.reps >= top ? s.reps : s.reps + 1 })), why: 'One more rep a set than last time.' }
}

const BIG: Muscle[] = ['Legs', 'Back', 'Chest', 'Shoulders'], SMALL: Muscle[] = ['Core', 'Arms']
/** Which exercises: two big muscles (three for beginners) and one small one, the longest untrained first. */
function choose(mine: Workout[], p: Who, hurts: string[]): Exercise[] {
  const fresh = p.experience === 'new', seen = lastTrained(mine), order = new Map(mine.toReversed().flatMap(w => w.lifts.map(l => [l.name, w.at] as const)))
  const can = EXERCISES.filter(e => KIT[p.kit].includes(e.equipment) && !e.loads.some(j => hurts.includes(j)))
  const score = (e: Exercise) => (order.has(e.name) ? 4 : 0) + (e.equipment === 'Bodyweight' ? 0 : 2) + (fresh && e.equipment === 'Barbell' ? 0 : 1) // what you know, then what your kit is for, and no barbell on day one
  const from = (m: Muscle, n: number) => { const all = can.filter(e => e.muscle === m).sort((a, b) => score(b) - score(a)), a = all[0], b = all.find(e => e.move !== a?.move); return [a, ...(n > 1 ? [b] : [])].filter(x => !!x) }
  const oldest = (g: Muscle[]) => g.filter(m => can.some(e => e.muscle === m)).sort((a, b) => (seen.get(a) ?? '').localeCompare(seen.get(b) ?? ''))
  const big = oldest(BIG).slice(0, fresh ? 3 : 2).map(m => from(m, fresh ? 1 : 2)), small = oldest(SMALL).slice(0, 1).flatMap(m => from(m, 1))
  return [...big.map(x => x[0]), ...big.flatMap(x => x.slice(1)), ...small]
}
export function makePlan(mine: Workout[], p: Who, day: string, short = false): Plan {
  const picks = choose(mine, p, p.hurts), use = short ? picks.slice(0, 3) : picks, seen = lastTrained(mine), told = new Set<Muscle>()
  const lifts = use.map((e, i): PlanLift => {
    const n = p.experience === 'new' ? 2 : p.experience === 'regular' && i < 2 && !short ? 4 : 3, last = past(mine, e.name)[0], to = next(e.name, mine, p, day, n), d = seen.get(e.muscle)
    const due = told.has(e.muscle) ? '' : d ? `${e.muscle} last trained ${ago(d, day)}. ` : `No ${e.muscle.toLowerCase()} in your log yet. `
    told.add(e.muscle); return { name: e.name, muscle: e.muscle, sets: to.sets, why: due + to.why, last: last ? { day: last.day, sets: last.sets } : null }
  })
  const muscles = [...new Set(use.map(e => e.muscle))], main = muscles.filter(m => BIG.includes(m)), named = main.length ? main : muscles
  return { title: named.length > 2 ? 'Full body' : named.length ? list(named.map((m, i) => i ? m.toLowerCase() : m)) : 'Rest', muscles, lifts, short, hurts: p.hurts,
    cut: p.hurts.length ? choose(mine, p, []).filter(e => e.loads.some(j => (p.hurts as Joint[]).includes(j))).map(e => e.name) : [] }
}

/** Weeks in a row with at least one workout. This week counts once you train, and doesn't break the run before that. */
export function weeksInARow(days: string[], today: string) {
  const monday = (d: string) => Date.parse(d) - weekday(d) * DAY, weeks = new Set(days.map(monday)); let w = monday(today), n = 0
  if (!weeks.has(w)) w -= 7 * DAY
  for (; weeks.has(w); w -= 7 * DAY) n++
  return n
}
/** The last four weeks as days, Monday first. */
export const fourWeeks = (today: string) => Array.from({ length: 28 }, (_, i) => new Date(Date.parse(today) - (weekday(today) + 21 - i) * DAY).toISOString().slice(0, 10))

const WORDS: [RegExp, Muscle][] = [[/\bchest|\bpecs?\b/, 'Chest'], [/\bback\b|\blats?\b/, 'Back'], [/\blegs?\b(?! press| curl| ext)|\bquads?\b|\bglutes?\b/, 'Legs'], [/\bshoulders?\b(?! press)|\bdelts?\b/, 'Shoulders'], [/\barms?\b(?! cable)|\bbiceps?\b|\btriceps?\b(?! push)/, 'Arms'], [/\bcore\b|\babs\b/, 'Core']]
const plain = (s: string) => s.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim()
/** The logged or known exercise someone means, or several when it could be more than one. */
function lifts(t: string, mine: Workout[]): string[] {
  const names = [...new Set([...mine.flatMap(w => w.lifts.map(l => l.name)), ...EXERCISES.map(e => e.name)])], has = (w: string) => new RegExp(`\\b${w}s?\\b`).test(t)
  const exact = names.filter(n => t.includes(plain(n))); if (exact.length) return [exact.sort((a, b) => b.length - a.length)[0]]
  const skip = new Set(['barbell', 'dumbbell', 'machine', 'cable', 'smith', 'press', 'single', 'arm', 'close', 'grip', 'side', 'leg', 'bodyweight', 'wide', 'up', 'push', 'back', 'shoulder'])
  const pairs = names.filter(n => { const w = plain(n).split(' '); return w.some((x, i) => i && t.includes(`${w[i - 1]} ${x}`)) }); if (pairs.length) return pairs
  return names.filter(n => plain(n).split(' ').some(w => w.length > 2 && !skip.has(w) && has(w)))
}
export const CAN = "I can answer from your log: when you last did a lift or trained a muscle, your best set, who trained today, and why today's plan looks the way it does."
/** Better one safety screen too many than one too few. */
const DANGER = /\bbreath|\bfaint|passed out|black(ed|ing)? ?out|\bdizz|heart (pain|attack)|\bseene?\b.*\bdard\b|\bchakkar|\bsaa?ns\b|\bbehosh/, DANGER_SCRIPT = /(सीने|छाती).*दर्द|साँस|सांस|चक्कर|बेहोश|(நெஞ்சு|மார்பு).*வலி|மூச்சு|மயக்க/
/** Answers only what the log can answer. 'safety' means stop everything and show the safety screen. */
export function answer(text: string, s: Pick<State, 'mine' | 'friends' | 'day'>, plan: Plan): string {
  const t = plain(text), { mine, day } = s, logged = (n: string) => past(mine, n)
  if (DANGER.test(t) || (/\bchest\b/.test(t) && /pain|hurt|tight|pressure|dard/.test(t)) || DANGER_SCRIPT.test(text)) return 'safety'
  if (/\bhurt|\bpain|\binjur|\bdard\b|\bsore\b/.test(t)) return 'If it is sharp, sudden or stays, stop and see a doctor or a physio. To leave out lifts that load a joint, set what hurts on the You tab. Your plan changes right away.'
  if (/\bwho\b.*\b(train|work|been|gym|log)|trained today/.test(t)) {
    if (!s.friends.length) return 'You have no friends here yet. Send an invite link and you will see when they train.'
    const yes = s.friends.filter(f => f.trainedToday).map(f => f.name), no = s.friends.filter(f => !f.trainedToday).map(f => f.name), me = mine.some(w => w.day === day)
    return (yes.length ? `${list(me ? ['You', ...yes] : yes)} trained today.` : me ? 'You trained today.' : 'Nobody has logged a workout today yet.') + (no.length && (yes.length || me) ? ` Nothing from ${list(no).replace(/ and (?=[^,]*$)/, ' or ')} yet.` : '')
  }
  if (/\bwhy\b/.test(t)) return plan.lifts.length ? `${plan.title}. ${plan.lifts.map(l => `${l.name}: ${l.why}`).join(' ')}` : `Every exercise I know for your kit loads something you said hurts: ${list(plan.hurts)}. Rest, or ask a physio what is safe.`
  const about = /\bbest|heaviest|\bmax\b|record|\bpr\b|\bpb\b|most/.test(t), last = /\blast|\bwhen\b|\bsince\b|how long|\bdid\b|previous|\bago\b/.test(t)
  if (about || last) {
    const muscle = WORDS.find(([r]) => r.test(t))?.[1], named = lifts(t, mine), done = named.filter(n => logged(n).length)
    if (about) {
      if (!done.length) return named.length ? `You haven't logged ${named.length === 1 ? named[0] : 'that'} yet.` : 'Best set of which exercise? Name one you have logged.'
      return done.slice(0, 3).map(n => { const h = logged(n), top = best(h.flatMap(x => x.sets)), d = h.findLast(x => x.sets.some(y => y.kg === top.kg && y.reps === top.reps))!; return `${n}: ${showSet(top)}, ${ago(d.day, day)}.` }).join(' ')
    }
    if (done.length) return done.slice(0, 3).map(n => `${n}: ${showSets(logged(n)[0].sets)}, ${ago(logged(n)[0].day, day)}.`).join(' ')
    if (muscle && !(named.length === 1 && t.includes(plain(named[0])))) {
      const w = mine.filter(x => x.lifts.some(l => byName(l.name)?.muscle === muscle)).sort((a, b) => b.at - a.at)[0]
      return w ? `${muscle}: ${ago(w.day, day)}. ${w.lifts.filter(l => byName(l.name)?.muscle === muscle).map((l: Lift) => `${l.name} ${showSets(l.sets)}`).join(', ')}.` : `You haven't logged any ${muscle.toLowerCase()} work yet.`
    }
    if (named.length) return `You haven't logged ${named.length === 1 ? named[0] : 'that'} yet.`
    if (/train|work ?out|\bgym\b/.test(t)) { const w = [...mine].sort((a, b) => b.at - a.at)[0]; return w ? `You last trained ${ago(w.day, day)}: ${w.title}, ${w.mins} minutes.` : "You haven't logged a workout yet." }
  }
  return `I can't answer that yet. ${CAN}`
}
