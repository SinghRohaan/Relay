// From what someone said or wrote to sets in a workout. Plain rules, no model, so a number nobody said can't end up in the log.
import type { SetRow } from './api.ts'
import { EXERCISES } from './exercises.ts'

export type Item = { name: string; sets: { kg: number | ''; reps: number | ''; done: boolean }[] }
/** One set as it was said. No name means the exercise they are on, no weight means the one they are using. */
export type Said = { name: string | null; kg: number | null; reps: number }
/** One line of a written plan. What wasn't written stays null, and `check` marks what was hard to read. */
export type Written = { name: string; sets: number | null; reps: number | null; kg: number | null; check: boolean }

const SAME: [RegExp, string][] = [[/\bpull[ -]?downs?\b/g, 'pulldown'], [/\bpush[ -]?ups?\b/g, 'pushup'], [/\bpush[ -]?downs?\b/g, 'pushdown'], [/\b(db|dumb ?bells?|dumbells?)\b/g, 'dumbbell'], [/\b(bb|bar ?bells?)\b/g, 'barbell'],
  [/\b(ohp|military press|over ?head press)\b/g, 'shoulder press'], [/\brdls?\b/g, 'romanian deadlift'], [/\btriceps?\b/g, 'triceps'], [/\bbiceps?\b/g, 'biceps'], [/\b(flyes|flies|flys)\b/g, 'fly'], [/\bcrunches\b/g, 'crunch'], [/\bpresses\b/g, 'press'], [/\bpec dec?k\b/g, 'chest fly machine'], [/\bbenchpress\b/g, 'bench press']]
/** Lower case, one spelling for each thing, no plural s. */
const words = (s: string) => { let t = ` ${s.toLowerCase().replace(/[^a-z0-9 -]+/g, ' ')} `; for (const [r, w] of SAME) t = t.replace(r, w); return [...new Set(t.replace(/-/g, ' ').split(/\s+/).filter(w => w && !SMALL.has(w)).map(w => w.length > 3 && /[^s]s$/.test(w) && w !== 'triceps' && w !== 'biceps' ? w.slice(0, -1) : w))] }
const SMALL = new Set(['the', 'a', 'an', 'of', 'on', 'with', 'my', 'for', 'and', 'in', 'exercise', 'set', 'kg'])
/** Other words people use for a lift. */
const ALSO: Record<string, string> = { 'Barbell Bench Press': 'flat chest', 'Dumbbell Bench Press': 'flat chest', 'Barbell Squat': 'back', 'Barbell Curl': 'biceps', 'Dumbbell Curl': 'biceps', 'Triceps Pushdown': 'rope', 'Calf Raise': 'standing', 'Dead Bug': 'deadbug', 'Lat Pulldown (Cable)': 'wide grip', 'Dumbbell Shoulder Press': 'seated', 'Side Lateral Raise': 'dumbbell side', 'Lying Leg Curl': 'hamstring', 'Face Pull': 'rope', 'Cable Fly': 'chest crossover' }
/** These change what the lift is, so Relay never adds them for you. "Deadlift" isn't a Romanian deadlift. */
const APART = ['romanian', 'incline', 'goblet', 'close', 'wide', 'single', 'pike', 'reverse', 'smith', 'bodyweight']
/** Too little to go on, unless it is the only one like it in your workout. */
const VAGUE = new Set(['press', 'curl', 'row', 'raise', 'fly', 'machine', 'cable', 'dumbbell', 'barbell', 'leg', 'chest', 'shoulder', 'back', 'dumbbell press', 'cable curl', 'side', 'pushdown machine'])
const KNOWN = EXERCISES.map(e => ({ name: e.name, own: words(e.name), all: new Set([...words(e.name), ...words(e.equipment), ...words(ALSO[e.name] ?? '')]) }))

/** The exercise someone means, or null when Relay doesn't know it or can't be sure. `here` are the ones in their workout, which come first. */
export function match(said: string, here: string[] = []): string | null {
  const t = words(said); if (!t.length) return null
  const plain = t.join(' '), exact = here.find(n => words(n).join(' ') === plain); if (exact) return exact
  const fits = (all: Set<string>) => t.every(w => all.has(w))
  const mine = here.filter(n => fits(KNOWN.find(k => k.name === n)?.all ?? new Set(words(n))) && !words(n).some(w => APART.includes(w) && !t.includes(w))); if (mine.length === 1) return mine[0]
  if (VAGUE.has(plain)) return null
  const left = (k: typeof KNOWN[number]) => k.own.filter(w => !t.includes(w))
  return KNOWN.filter(k => fits(k.all) && !left(k).some(w => APART.includes(w))).sort((a, b) => left(a).length - left(b).length)[0]?.name ?? null
}

const real = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
const LB = 0.45359237, POUNDS = /(?<![a-z])(lbs?|pounds?)(?![a-z])|पाउंड|पौंड/i, KILOS = /(?<![a-z])(kgs?|kilos?|kilograms?)(?![a-z])|किलो/i
/** Every number written in a sentence. */
const numbers = (s: string) => new Set((s.replace(/(\d)[,٬](\d{3})\b/g, '$1$2').match(/\d+(?:\.\d+)?/g) ?? []).map(Number))
/**
 * Checks what the model wrote down against the words that were heard. Null when something doesn't add up:
 * a weight or a count that nobody said, or a shape Relay didn't ask for.
 */
export function checkSaid(out: unknown, heard: string, here: string[] = []): Said[] | null {
  const rows = (out as { sets?: unknown } | null)?.sets, said = numbers(heard)
  if (!Array.isArray(rows) || rows.length > 20) return null
  const lb = POUNDS.test(heard); if (lb && KILOS.test(heard)) return null // the unit is read from the words too, never from the model
  const done: Said[] = []
  for (const r of rows as Record<string, unknown>[]) {
    if (!r || typeof r !== 'object' || !real(r.reps, 1, 1000) || !Number.isInteger(r.reps) || !said.has(r.reps)) return null
    const w = r.weight === 0 && !said.has(0) ? null : r.weight ?? null; if (w !== null && !(real(w, 0, 1000) && said.has(w))) return null
    const name = typeof r.exercise === 'string' ? r.exercise.replace(/\s+/g, ' ').trim().slice(0, 60) : ''
    done.push({ name: name ? match(name, here) ?? name[0].toUpperCase() + name.slice(1) : null, kg: w === null ? null : lb ? Math.round((w as number) * LB * 2) / 2 : w as number, reps: r.reps })
  }
  return done
}

/** The same for a photographed plan. Lines without a name are dropped, and numbers that make no sense become "not written". */
export function checkWritten(out: unknown, sure: (row: number) => number): { title: string; lifts: Written[] } {
  const o = (out ?? {}) as Record<string, unknown>, rows = Array.isArray(o.exercises) ? o.exercises as Record<string, unknown>[] : [], n = (x: unknown, hi: number, whole = true) => real(x, 1, hi) && (!whole || Number.isInteger(x)) ? x : null
  const lifts = rows.slice(0, 30).flatMap((r, i): Written[] => { const name = typeof r?.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 60) : ''; return name ? [{ name: match(name) ?? name[0].toUpperCase() + name.slice(1), sets: n(r.sets, 20), reps: n(r.reps, 1000), kg: real(r.weight_kg, 0.5, 1000) ? Math.round(r.weight_kg * 100) / 100 : null, check: sure(i) < 0.7 }] : [] })
  return { title: typeof o.title === 'string' ? o.title.replace(/\s+/g, ' ').trim().slice(0, 60) : '', lifts }
}
/** A workout made from a plan, nothing logged yet. The same lift on two lines becomes one. */
export function fromPlan(lifts: Written[]): Item[] {
  const all = new Map<string, Item>()
  for (const l of lifts) { const sets = Array.from({ length: l.sets ?? 1 }, () => ({ kg: l.kg ?? '' as const, reps: l.reps ?? '' as const, done: false })), had = all.get(l.name); if (had) had.sets.push(...sets); else all.set(l.name, { name: l.name, sets }) }
  return [...all.values()].map(i => ({ ...i, sets: i.sets.slice(0, 20) }))
}

/** What will be logged, worked out before anything is saved. `kg` is '' when they never said a weight and Relay has none to go by. `own` marks a weight they said or typed. */
export type Ready = { name: string; sets: { kg: number | ''; reps: number; own: boolean }[] }
/** Two entries can have one name: the one with sets left comes first. */
const entry = (items: Item[], name: string) => items.find(i => i.name === name && i.sets.some(s => !s.done)) ?? items.find(i => i.name === name)
/** `last` is the lift logged last. Without a name that is the one they mean while it has sets left, or when they said "same" weight. */
export function ready(items: Item[], said: Said[], free: (name: string) => boolean, last = '', same = false): Ready[] {
  const was = entry(items, last), now = was && (same || was.sets.some(s => !s.done)) ? was : items.find(i => i.sets.some(s => !s.done)) ?? was ?? items.at(-1), out: Ready[] = []; let name = now?.name ?? ''
  for (const s of said) {
    name = s.name ?? name; if (!name) return []
    let to = out.find(o => o.name === name); if (!to) out.push(to = { name, sets: [] })
    const it = entry(items, name), next = it?.sets.filter(x => !x.done)[to.sets.length], done = it?.sets.findLast(x => x.done), before = to.sets.at(-1)
    const kg = [s.kg, before?.kg, free(name) ? 0 : null, done?.kg, next?.kg].find(k => k !== null && k !== undefined && k !== '') ?? ''
    to.sets.push({ reps: s.reps, kg, own: s.kg !== null || !!before?.own })
  }
  return out
}
/** They picked another exercise for these sets. Weights they said stay, the others are worked out again. */
export const rename = (items: Item[], a: Ready, name: string, free: (name: string) => boolean): Ready => ready(items, a.sets.map(s => ({ name, reps: s.reps, kg: s.own && s.kg !== '' ? s.kg : null })), free)[0] ?? { ...a, name }
/** Sets that still fit: an exercise holds twenty. */
export const MOST = 20
export const room = (items: Item[], name: string) => MOST - (entry(items, name)?.sets.filter(s => s.done).length ?? 0)
/** Fills the next open sets, adds sets when there are more, and adds the exercise when it isn't in the workout yet. */
export function logSaid(items: Item[], add: Ready[]): Item[] {
  const all = items.map(i => ({ ...i, sets: [...i.sets] }))
  for (const a of add) {
    let it = entry(all, a.name); if (!it) all.push(it = { name: a.name, sets: [] })
    for (const s of a.sets) { const k = it.sets.findIndex(x => !x.done), row = { kg: s.kg, reps: s.reps, done: true }; if (k >= 0) it.sets[k] = row; else if (it.sets.length < MOST) it.sets.push(row) }
  }
  return all
}
/** Only what was logged, as the server keeps it. */
export const logged = (items: Item[]) => items.map(i => ({ name: i.name, sets: i.sets.filter(x => x.done).map((x): SetRow => ({ kg: Number(x.kg) || 0, reps: Number(x.reps) || 0 })) })).filter(l => l.sets.length)
