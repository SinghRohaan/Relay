import { type ReactNode } from 'react'
import type { Goal, Lang, Profile } from '../../shared/api.ts'
import { ADULT, band, bmi, bmiText, checkBody, checkTarget, cmToFtIn, CUTS, firstTarget, ftInToCm, healthyRange, heightSlip, kgToLb, LANGS, lbToKg, targetLimits, weeksTo, weightSlip, weightText, type Band, type Units, type Wrong } from '../../shared/body.ts'
import { Icon, Row } from './ui.tsx'
import './onboarding.css'

export const GOALS: [Goal, string, string, string][] = [['gain', 'Gain weight', 'Build size, a little at a time', 'up'], ['lose', 'Lose weight', 'Slowly, so it stays off', 'down'], ['maintain', 'Stay where I am', 'Keep my weight, keep moving', 'same'], ['stronger', 'Get stronger', 'Lift more than last month', 'lift']]
export const EXPERIENCE: [Profile['experience'], string, string][] = [['new', 'Just starting', 'Or coming back after a long break'], ['some', 'Under a year', 'I know the basic lifts'], ['regular', 'Over a year', 'I train most weeks']]
export const KIT: [Profile['kit'], string, string][] = [['gym', 'A full gym', 'Machines, bars and dumbbells'], ['dumbbells', 'Dumbbells', 'At home or anywhere'], ['none', 'Nothing yet', 'My own body weight is enough']]
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`.replace(' ', '\u00a0') }
export const list = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`
export const daysText = (d: number[]) => d.length === 7 ? 'every day' : list(d.map(i => DAYS[i]))

const GOAL_ICON: Record<string, ReactNode> = { up: <path d="M4 17 10 11l3.500 3.500L20 8M15 8h5v5" />, down: <path d="M4 8l6 6 3.500-3.500L20 17M15 17h5v-5" />, same: <path d="M4 9.500h16M4 14.500h16" /> }
export const GoalIcon = ({ n }: { n: string }) => GOAL_ICON[n] ? <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{GOAL_ICON[n]}</svg> : <Icon n={n} />

/** A list where you tap one answer. */
export function Pick<T extends string>({ options, value, onPick, label }: { options: [T, string, string?, ReactNode?][]; value?: T; onPick: (v: T) => void; label: string }) {
  return <div className="card pick" role="group" aria-label={label}>{options.map(([v, title, sub, icon]) => <button key={v} type="button" className="row" aria-pressed={v === value} onClick={() => onPick(v)}>{icon && <span className="ico soft">{icon}</span>}<span className="t"><strong>{title}</strong>{sub && <small>{sub}</small>}</span><span className="tick">{v === value && <Icon n="check" s="sm" />}</span></button>)}</div>
}
export const DayPick = ({ days, set }: { days: number[]; set: (d: number[]) => void }) => <div className="daypick" role="group" aria-label="Training days">{DAYS.map((d, i) => <button key={d} type="button" aria-label={d} aria-pressed={days.includes(i)} onClick={() => set(days.includes(i) ? days.filter(x => x !== i) : [...days, i].sort())}>{d.slice(0, 3)}</button>)}</div>
export const LangPick = ({ lang, set }: { lang?: Lang; set: (l: Lang) => void }) => <div className="langs" role="group" aria-label="Language">{(Object.keys(LANGS) as Lang[]).map(l => <button key={l} type="button" aria-pressed={lang === l} onClick={() => set(l)}><strong lang={l}>{LANGS[l][0]}</strong>{l !== 'en-IN' && <small>{LANGS[l][1]}</small>}<span className="tick">{lang === l && <Icon n="check" s="sm" />}</span></button>)}</div>
const TIMES = ['06:00', '08:00', '18:00', '20:00']
export const TimePick = ({ time, set }: { time: string; set: (t: string) => void }) => <div className="timepick"><div className="chips" role="group" aria-label="Common times">{TIMES.map(t => <button key={t} type="button" className="chip" aria-pressed={t === time} onClick={() => set(t)}>{clock(t)}</button>)}</div>
  <label className="input"><small>Or an exact time</small><input type="time" value={time} onChange={e => set(e.target.value)} /></label></div>

/** What someone typed about their body, kept as text so half-typed numbers survive. */
export type Typed = { age: string; hu: 'cm' | 'ft'; h: string; ft: string; inch: string; wu: 'kg' | 'lb'; w: string; sure?: string }
export const EMPTY: Typed = { age: '', hu: 'cm', h: '', ft: '', inch: '', wu: 'kg', w: '' }
const num = (s: string) => /^\d+([.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(',', '.')) : NaN
const tidy = (n: number) => String(+n.toFixed(1))
export const unitsOf = (t: Typed): Units => t.wu === 'lb' ? 'imperial' : 'metric'
export const typedFrom = (p: Profile): Typed => { const [ft, inch] = cmToFtIn(p.heightCm), lb = p.units === 'imperial'; return { age: String(p.age), hu: lb ? 'ft' : 'cm', h: tidy(p.heightCm), ft: String(ft), inch: String(inch), wu: lb ? 'lb' : 'kg', w: tidy(lb ? kgToLb(p.weightKg) : p.weightKg) } }
export type BodyNow = { age: number; heightCm: number; weightKg: number }
/** Something typed that looks like the wrong unit. Both answers are offered; nothing is changed without asking. */
export type Slip = { field: 'heightCm' | 'weightKg'; ask: string; yes: string; no?: string; fix: Partial<Typed> }
const cmOf = (t: Typed) => t.hu === 'cm' ? num(t.h) : ftInToCm(num(t.ft), t.inch.trim() ? num(t.inch) : 0)
export function readBody(t: Typed): { body: BodyNow } | { wrong: Wrong } | { slip: Slip } {
  const age = num(t.age), cm = cmOf(t), n = num(t.w)
  if (age < 13) return { wrong: { error: 'Relay is for people aged 13 and over.', field: 'age' } }
  if (!t.age.trim()) return { wrong: { error: 'Enter your age.', field: 'age' } }
  const meant = t.hu === 'cm' ? heightSlip(t.h.trim().replace(',', '.')) : null
  if (meant) { const [ft, inch] = cmToFtIn(meant); return { slip: { field: 'heightCm', ask: `Did you mean ${tidy(meant)} cm, about ${ft} ft ${Math.round(inch)} in?`, yes: `Yes, ${tidy(meant)} cm`, fix: { h: tidy(meant) } } } }
  if (t.hu === 'ft' && num(t.inch) >= 12) return { wrong: { error: 'Inches go from 0 to 11. Move the rest into feet.', field: 'heightCm' } }
  const body = { age, heightCm: Math.round(cm * 100) / 100, weightKg: Math.round((t.wu === 'lb' ? lbToKg(n) : n) * 100) / 100 }
  if (!t.w.trim() && cm > 0) { const w = checkBody({ ...body, weightKg: 60 }); return { wrong: w && w.field !== 'weightKg' ? w : { error: 'Enter your weight.', field: 'weightKg' } } }
  const other = t.wu === 'kg' ? 'lb' : 'kg', key = `${n} ${t.wu} ${Math.round(cm)}`
  if (t.sure !== key && cm >= 100 && cm <= 250 && weightSlip(n, t.wu, cm)) return { slip: { field: 'weightKg', ask: `Just checking the unit. Is that ${tidy(n)} ${t.wu} or ${tidy(n)} ${other}?`, yes: `${tidy(n)} ${other}`, no: `${tidy(n)} ${t.wu}`, fix: { wu: other, sure: key } } }
  const wrong = checkBody(body)
  return wrong ? { wrong } : { body }
}

const UnitToggle = <T extends string>({ units, value, set, label }: { units: [T, string][]; value: T; set: (u: T) => void; label: string }) => <div className="units" role="group" aria-label={label}>{units.map(([u, l]) => <button key={u} type="button" aria-pressed={u === value} onClick={() => u !== value && set(u)}>{l}</button>)}</div>
const Big = ({ id, label, value, set, unit, bad, max = 6 }: { id: string; label: string; value: string; set: (v: string) => void; unit: string; bad?: boolean; max?: number }) => <span className="big-in"><input id={id} aria-label={label} inputMode="decimal" autoComplete="off" maxLength={max} value={value} style={{ width: `${Math.max(1.2, value.replace(/[.,]/, '').length * 0.64 + (/[.,]/.test(value) ? 0.4 : 0.1))}em` }} aria-invalid={bad || undefined} aria-describedby={bad ? 'body-err' : undefined} onChange={e => set(e.target.value)} /><em aria-hidden="true">{unit}</em></span>

/** Age, height and weight, in whatever units someone thinks in. */
export function BodyFields({ t, set, wrong, slip }: { t: Typed; set: (t: Partial<Typed>) => void; wrong?: Wrong | null; slip?: Slip | null }) {
  const cm = cmOf(t), w = num(t.w)
  const toHu = (hu: 'cm' | 'ft') => { const [ft, inch] = cmToFtIn(cm); set(cm > 0 ? hu === 'cm' ? { hu, h: String(Math.round(cm * 2) / 2) } : { hu, ft: String(ft), inch: tidy(inch) } : { hu }) }
  const toWu = (wu: 'kg' | 'lb') => set(w > 0 ? { wu, w: tidy(wu === 'lb' ? kgToLb(w) : lbToKg(w)) } : { wu })
  const help = (f: string) => slip?.field === f ? <div className="note sun ob-help" role="alert"><span>{slip.ask}<span className="ob-fix"><button type="button" className="btn sm" onClick={() => set(slip.fix)}>{slip.yes}</button>{slip.no && <button type="button" className="btn sm white" onClick={() => set({ sure: slip.fix.sure })}>{slip.no}</button>}</span></span></div>
    : wrong?.field === f ? <p className="note sun ob-help" id="body-err" role="alert">{wrong.error}</p> : null
  const bad = (f: string) => wrong?.field === f
  return <div className="body-fields">
    <div className="card big-field"><label htmlFor="b-age">Age</label><Big id="b-age" label="Age in years" value={t.age} set={age => set({ age })} unit="years" bad={bad('age')} max={3} /></div>{help('age')}
    <div className="card big-field"><label htmlFor={t.hu === 'cm' ? 'b-h' : 'b-ft'}>Height</label>{t.hu === 'cm' ? <Big id="b-h" label="Height in centimetres" value={t.h} set={h => set({ h })} unit="cm" bad={bad('heightCm')} /> : <span className="two"><Big id="b-ft" label="Height, feet" value={t.ft} set={ft => set({ ft })} unit="ft" bad={bad('heightCm')} max={1} /><Big id="b-in" label="Height, inches" value={t.inch} set={inch => set({ inch })} unit="in" bad={bad('heightCm')} max={4} /></span>}
      <UnitToggle label="Height unit" units={[['cm', 'cm'], ['ft', 'ft in']]} value={t.hu} set={toHu} /></div>{help('heightCm')}
    <div className="card big-field"><label htmlFor="b-w">Weight</label><Big id="b-w" label={`Weight in ${t.wu === 'kg' ? 'kilograms' : 'pounds'}`} value={t.w} set={v => set({ w: v })} unit={t.wu} bad={bad('weightKg')} /><UnitToggle label="Weight unit" units={[['kg', 'kg'], ['lb', 'lb']]} value={t.wu} set={toWu} /></div>{help('weightKg')}
  </div>
}

const SAYS: Record<Band, [string, string]> = {
  below: ['Below the healthy range', 'Eating a bit more and lifting both help. If your weight dropped without you trying, please see a doctor.'],
  healthy: ['In the healthy range', 'Nothing to fix here. Train for how you want to feel.'],
  near: ['Just above the healthy range', 'Very common, and muscle can put you here too. Moving a few days a week is a good start.'],
  above: ['Above the healthy range', 'This is a starting point, not a verdict. Training does you good at any weight, and a doctor can tell you far more than one number.'],
}
const LO = 15, HI = 35, along = (b: number) => (Math.min(HI, Math.max(LO, b)) - LO) / (HI - LO) * 100
/** The BMI result: number, where it falls, and the healthy range for this height. Under 18 there is no number to judge. */
export function BmiPanel({ body, units, compact }: { body: BodyNow; units: Units; compact?: boolean }) {
  if (body.age < ADULT) return <div className="panel bmi"><small>BMI works differently before 18</small><h2>You're still growing</h2><p>Under 18, a doctor reads BMI against growth charts for your age and sex. The adult ranges don't fit you, so Relay doesn't use them and won't set a target weight.</p></div>
  const b = bmi(body.weightKg, body.heightCm), [title, text] = SAYS[band(b)], [lo, hi] = healthyRange(body.heightCm, units), u = units === 'imperial' ? 'lb' : 'kg'
  const cm = +body.heightCm.toFixed(1), [ft, inch] = cmToFtIn(body.heightCm), tall = units === 'imperial' ? `${ft} ft ${+inch.toFixed(1)} in` : `${cm} cm`
  return <div className="panel bmi">
    <small>Your BMI</small><div className="amount">{bmiText(b)}</div><h2>{title}</h2>{!compact && <p>{text}</p>}
    <div className="scale" role="img" aria-label={`Your BMI is ${bmiText(b)}. ${title}. The healthy range is 18.5 to under 23. The next marks are 23 and 25.`}>
      <div className="scale-bar"><i className="below" style={{ width: `${along(18.5)}%` }} /><i className="healthy" style={{ width: `${along(23) - along(18.5)}%` }} /><i className="near" style={{ width: `${along(25) - along(23)}%` }} /><i className="above" /></div>
      <b className="mark" style={{ left: `${along(b)}%` }} />
      {[CUTS.healthy, CUTS.near, CUTS.above].map(c => <span key={c} className="cut" style={{ left: `${along(c)}%` }}>{c}</span>)}<span className="cut good" style={{ left: `${along(20.75)}%` }}>Healthy</span>
    </div>
    <div className="bmi-range"><span>Healthy weight for {tall}</span><strong>{lo} to {hi} {u}</strong></div>
  </div>
}
export const BmiNotes = () => <><p className="sub bmi-note">BMI can't see muscle, doesn't fit pregnancy, and isn't a diagnosis. It's one rough guide.</p>
  <details className="how"><summary>How this is worked out<Icon n="right" s="sm" /></summary><p>BMI is your weight in kilograms divided by your height in metres, twice.</p><p>Relay uses the cut-offs Indian doctors use. Healthy is 18.5 to under 23. Indian guidelines call 23 to under 25 overweight, and 25 and up obesity. That's lower than the international marks of 25 and 30, because many South Asians get diabetes and heart trouble at a lower BMI.</p>
    <p>Read more: <a href="https://www.who.int/news-room/fact-sheets/detail/obesity-and-overweight" target="_blank" rel="noreferrer">World Health Organization</a>, <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC5903015/" target="_blank" rel="noreferrer">Indian cut-offs</a>, <a href="https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults" target="_blank" rel="noreferrer">NHS on what BMI misses</a></p></details></>

/** The target in kg, null when left out, or what is wrong with it. */
export function readTarget(goal: Goal, body: BodyNow, text: string, u: Units): { kg: number | null } | { wrong: Wrong } {
  if (!targetLimits(goal, body) || !text.trim()) return { kg: null }
  const n = num(text), kg = Math.round((u === 'imperial' ? lbToKg(n) : n) * 100) / 100, wrong = checkTarget(goal, body, kg, u)
  return wrong ? { wrong } : { kg }
}
/** The target to start from, as text in the person's units, or undefined when there is none. */
export const startTarget = (goal: Goal, body: BodyNow, u: Units) => { const n = firstTarget(goal, body, u); return n === null ? undefined : String(n) }
const later = (weeks: number, year: boolean) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(Date.now() + weeks * 7 * 86400000)
/** Target weight with an honest range of dates. */
export function TargetField({ goal, body, units, text, set, wrong }: { goal: 'gain' | 'lose'; body: BodyNow; units: Units; text: string; set: (s: string) => void; wrong?: Wrong | null }) {
  const r = readTarget(goal, body, text, units), u = units === 'imperial' ? 'lb' : 'kg', by = (d: number) => { const n = num(text); if (n > 0) set(tidy(n + d)) }
  const kg = 'kg' in r ? r.kg : null, [a, z] = kg ? weeksTo(goal, body.weightKg, kg) : [0, 0], year = z > 45
  const pace = units === 'imperial' ? goal === 'lose' ? '1 to 2 lb' : 'half to 1 lb' : goal === 'lose' ? '0.5 to 1 kg' : '0.25 to 0.5 kg'
  return <><div className="card target"><small>Now {weightText(body.weightKg, units)}</small>
      <div className="target-row"><button type="button" className="circle-btn tray" aria-label={`1 ${u} less`} onClick={() => by(-1)}><Icon n="minus" /></button><Big id="b-target" label={`Target weight in ${units === 'imperial' ? 'pounds' : 'kilograms'}`} value={text} set={set} unit={u} bad={!!wrong} /><button type="button" className="circle-btn tray" aria-label={`1 ${u} more`} onClick={() => by(1)}><Icon n="plus" /></button></div></div>
    {'wrong' in r ? <p className="note sun ob-help" id="body-err" role={wrong ? 'alert' : undefined}>{r.wrong.error}</p>
      : kg ? <div className="card" aria-live="polite"><Row icon="chart" title={`${pace} a week`} sub="A steady pace that's easier to keep up" /><Row icon="clock" title={z === 1 ? 'About a week' : a === z ? `About ${a} weeks` : `About ${a} to ${z} weeks`} sub={a === z ? `Around ${later(z, year)}` : `Between ${later(a, year)} and ${later(z, year)}`} /></div> : null}</>
}
