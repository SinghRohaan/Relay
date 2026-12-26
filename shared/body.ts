// Body maths and the rules for a profile. Pure, so the page and the server judge a body the same way.
//
// BMI = weight in kg / (height in m)², and the adult cut-offs 18.5, 25 and 30:
//   WHO, https://www.who.int/news-room/fact-sheets/detail/obesity-and-overweight
//   WHO, https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index (underweight is below 18.5)
// Relay uses the lower cut-offs for Asian Indians, 23 and 25:
//   Indian consensus statement 2009, https://pubmed.ncbi.nlm.nih.gov/19582986/ (its cut-offs are quoted in https://pmc.ncbi.nlm.nih.gov/articles/PMC5903015/)
//   Obesity and Metabolic Surgery Society of India with the Endocrine Society of India, December 2026: obesity from 25, and 23 to 24.9 needs a waist
//   measurement to confirm, https://theprint.in/health/tailor-made-for-indians-new-framework-argues-bmi-alone-isnt-enough-to-identify-obesity/3128535/
//   WHO expert consultation 2004, https://doi.org/10.1016/S0140-6736(03)15268-3: action points at 23 and 27.5 for Asian populations; 25 and 30 stay international.
// The 2025 Indian revision, https://doi.org/10.1016/j.dsx.2024.102989, starts "stage 1 obesity" at 23, and stage 2 needs a waist measurement and symptoms or illness.
// The 2025 Lancet commission, https://doi.org/10.1016/S2213-8587(24)00316-4, says BMI alone can't tell whether one person is healthy or ill. A self-check
// has only height and weight, so Relay shows where a number falls and never names an illness.
// The 2009 paper starts the normal range at 18.0. Relay uses WHO's 18.5, the more careful floor for a weight target.
// Under 18, BMI is read against age and sex growth charts, not these numbers: https://www.who.int/tools/growth-reference-data-for-5to19-years/indicators/bmi-for-age
//   and https://www.nhs.uk/health-assessment-tools/calculate-your-body-mass-index/calculate-bmi-for-adults (also: not for pregnancy, and it can't see muscle).
// Weekly pace. Losing 0.5 to 1 kg: https://www.nhs.uk/live-well/healthy-weight/managing-your-weight/tips-to-help-you-lose-weight/
//   and https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html (1 to 2 lb).
//   Gaining 0.25 to 0.5 kg while lifting: Iraki et al. 2019, https://pmc.ncbi.nlm.nih.gov/articles/PMC6680710/
import type { Goal, Lang, Profile } from './api.ts'

export type Units = Profile['units']
/** below, healthy, near (23 to under 25), above (25 and up) */
export type Band = 'below' | 'healthy' | 'near' | 'above'
export const CUTS = { healthy: 18.5, near: 23, above: 25 }
export const ADULT = 18, YOUNGEST = 13
export const LANGS: Record<Lang, [own: string, english: string]> = { 'en-IN': ['English', 'English'], 'hi-IN': ['हिन्दी', 'Hindi'], 'ta-IN': ['தமிழ்', 'Tamil'], 'te-IN': ['తెలుగు', 'Telugu'], 'kn-IN': ['ಕನ್ನಡ', 'Kannada'], 'ml-IN': ['മലയാളം', 'Malayalam'], 'mr-IN': ['मराठी', 'Marathi'], 'bn-IN': ['বাংলা', 'Bengali'], 'gu-IN': ['ગુજરાતી', 'Gujarati'], 'pa-IN': ['ਪੰਜਾਬੀ', 'Punjabi'] }
export const HURTS = ['Shoulder', 'Neck', 'Lower back', 'Elbow', 'Wrist', 'Hip', 'Knee', 'Ankle']

export const lbToKg = (lb: number) => lb * 0.45359237
export const kgToLb = (kg: number) => kg / 0.45359237
export const ftInToCm = (ft: number, inch: number) => (ft * 12 + inch) * 2.54
/** To the nearest tenth of an inch, and never 12 inches. */
export function cmToFtIn(cm: number): [ft: number, inch: number] { const tenths = Math.round(cm / 0.254); return [Math.floor(tenths / 120), (tenths % 120) / 10] }
export const heightText = (cm: number) => { const all = Math.round(cm / 2.54); return `${+cm.toFixed(1)} cm (${Math.floor(all / 12)} ft ${all % 12} in)` }
export const weightText = (kg: number, u: Units) => u === 'imperial' ? `${+kgToLb(kg).toFixed(1)} lb` : `${+kg.toFixed(1)} kg`

/** Not rounded. The nine decimals only remove floating point dust, so 18.5 is never read as 18.499999999999996. */
export const bmi = (kg: number, cm: number) => +(kg / (cm / 100) ** 2).toFixed(9)
export const band = (b: number): Band => b < CUTS.healthy ? 'below' : b < CUTS.near ? 'healthy' : b < CUTS.above ? 'near' : 'above'
/** One decimal, for display only. 22.96 shows as 22.9, so the number never contradicts the range it is judged in. */
export const bmiText = (b: number) => { const r = +b.toFixed(1); return (band(r) === band(b) ? r : Math.floor(b * 10) / 10).toFixed(1) }
/** Weights with a healthy BMI for this height: from the first, up to but not including the second. */
export const healthyKg = (cm: number): [number, number] => [CUTS.healthy, CUTS.near].map(c => c * (cm / 100) ** 2) as [number, number]
/** The healthy range in the person's own units, rounded inwards so both ends really are healthy. */
export function healthyRange(cm: number, u: Units): [number, number] {
  const [lo, hi] = healthyKg(cm).map(kg => u === 'imperial' ? kgToLb(kg) : kg), n = u === 'imperial' ? 1 : 10
  return [Math.ceil(lo * n - 1e-6) / n, (Math.ceil(hi * n - 1e-6) - 1) / n]
}

type Body = { age: number; heightCm: number; weightKg: number }
export type Wrong = { error: string; field: string }
/** Null when the numbers can belong to a person who may use Relay. */
export function checkBody({ age, heightCm: cm, weightKg: kg }: Body): Wrong | null {
  if (!Number.isInteger(age) || age < 1 || age > 100) return { error: 'Enter your age in whole years, up to 100.', field: 'age' }
  if (age < YOUNGEST) return { error: 'Relay is for people aged 13 and over.', field: 'age' }
  if (!(cm >= 100 && cm <= 250)) return { error: 'Enter a height between 100 and 250 cm (3 ft 4 in and 8 ft 2 in).', field: 'heightCm' }
  if (!(kg >= 25 && kg <= 300)) return { error: 'Enter a weight between 25 and 300 kg (55 and 660 lb).', field: 'weightKg' }
  const b = bmi(kg, cm)
  return b < 10 || b > 80 ? { error: "That height and weight don't fit together. Check both, and their units.", field: 'weightKg' } : null
}
/** The weight in kg someone probably meant if they left the wrong unit on, like 170 lb typed as kg. Ask, never assume. */
export function weightSlip(n: number, unit: 'kg' | 'lb', cm: number): number | null {
  const kg = bmi(n, cm), lb = bmi(lbToKg(n), cm), fits = (b: number) => b >= 16 && b < 40
  return unit === 'kg' ? (kg >= 42 && fits(lb) ? lbToKg(n) : null) : lb < 14.5 && fits(kg) ? n : null
}
/** The height in cm someone probably meant when they typed metres (1.72), feet and inches (5.8) or inches (68) into the cm box. */
export function heightSlip(typed: string): number | null {
  const n = Number(typed), [ft, inch] = typed.split('.').map(Number)
  if (n >= 1.2 && n <= 2.3) return Math.round(n * 1000) / 10
  if (n >= 4 && n < 8 && (inch ?? 0) < 12) return ftInToCm(ft, inch ?? 0)
  return n >= 48 && n <= 90 ? n * 2.54 : null
}

/** Why Relay won't set this goal for this body, kindly, or null when it is fine. */
export function goalStop(goal: Goal, { age, heightCm, weightKg }: Body): string | null {
  if (goal !== 'lose') return null
  if (age < ADULT) return "Relay doesn't set weight loss goals under 18. Moving more and getting stronger is a great place to start. If your weight worries you, talk to a doctor or an adult you trust."
  const lo = healthyKg(heightCm)[0]
  if (weightKg < lo) return "You're already below the healthy range for your height, so Relay won't set a goal to lose more. Gaining a little or getting stronger would do you more good. If your weight dropped without you trying, please see a doctor."
  return weightKg - lo < 1 ? "You're already at the low end of the healthy range for your height, so Relay won't set a goal to lose more. Staying here or getting stronger both fit well." : null
}
/** The lowest and highest target weight Relay accepts, or null when this goal or age has none. The lowest is always a healthy weight for this height. */
export function targetLimits(goal: Goal, body: Body): [number, number] | null {
  if (body.age < ADULT || goalStop(goal, body)) return null
  const [lo, hi] = healthyKg(body.heightCm), kg = body.weightKg
  if (goal === 'lose') return [lo, kg]
  return goal === 'gain' ? [kg, Math.max(hi, kg * 1.1)] : null // gaining: anywhere in the healthy range, or one step of 10%
}
export function checkTarget(goal: Goal, body: Body, target: number, u: Units): Wrong | null {
  const lim = targetLimits(goal, body), wrong = (error: string) => ({ error, field: 'targetKg' })
  if (!lim) return wrong(body.age < ADULT ? "Relay doesn't set a target weight for anyone under 18." : "This goal doesn't need a target weight.")
  if (!(target > 0)) return wrong('Enter a target weight, or leave it out.')
  const end = (kg: number, up: boolean) => { const n = u === 'imperial' ? 1 : 10, v = (u === 'imperial' ? kgToLb(kg) : kg) * n; return `${(up ? Math.ceil(v - 1e-6) : Math.floor(v + 1e-6)) / n} ${u === 'imperial' ? 'lb' : 'kg'}` }
  if (goal === 'lose') {
    if (target >= body.weightKg) return wrong('To lose weight, choose a target below what you weigh now. If you got where you wanted, switch your goal to staying there.')
    return target < lim[0] ? wrong(`That would be below the healthy range for your height. The lowest target Relay sets for you is ${end(lim[0], true)}.`) : null
  }
  if (target <= body.weightKg) return wrong('To gain weight, choose a target above what you weigh now. If you got where you wanted, switch your goal to staying there.')
  return target > lim[1] ? wrong(`That's a big step in one go. Start with a nearer target, up to ${end(lim[1], false)}.`) : null
}
/** A first target in the person's own units, up to the next half kilo or whole pound: 5% from here, or the edge of the healthy range if someone is below it. */
export function firstTarget(goal: Goal, body: Body, u: Units): number | null {
  const lim = targetLimits(goal, body), kg = body.weightKg
  if (!lim) return null
  const t = goal === 'lose' ? Math.max(lim[0], kg * 0.95) : kg < healthyKg(body.heightCm)[0] ? healthyKg(body.heightCm)[0] : Math.min(lim[1], kg * 1.05)
  return u === 'imperial' ? Math.ceil(kgToLb(t) - 1e-6) : Math.ceil(t * 2 - 1e-6) / 2
}
export const PACE = { lose: [0.5, 1], gain: [0.25, 0.5] } as const
/** Whole weeks to the target at the fast and the slow end of a sensible pace. */
export const weeksTo = (goal: 'lose' | 'gain', from: number, to: number): [number, number] => { const d = +Math.abs(from - to).toFixed(6); return [Math.max(1, Math.ceil(d / PACE[goal][1])), Math.max(1, Math.ceil(d / PACE[goal][0]))] }

const oneOf = <T extends string>(v: unknown, all: readonly T[]) => all.includes(v as T)
const round = (n: number) => Math.round(n * 100) / 100
/** Reads a profile from anywhere. Keeps only known fields. */
export function checkProfile(x: unknown): { ok: Profile } | Wrong {
  const p = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>, n = (k: string) => typeof p[k] === 'number' && Number.isFinite(p[k]) ? round(p[k]) : NaN
  if (!oneOf(p.goal, ['gain', 'lose', 'maintain', 'stronger'])) return { error: 'Choose a goal.', field: 'goal' }
  const goal = p.goal as Goal, body = { age: typeof p.age === 'number' ? p.age : NaN, heightCm: n('heightCm'), weightKg: n('weightKg') }, bad = checkBody(body)
  if (bad) return bad
  if (!oneOf(p.units, ['metric', 'imperial'])) return { error: 'Choose kg or lb.', field: 'units' }
  const stop = goalStop(goal, body), units = p.units as Units, target = p.targetKg == null ? null : n('targetKg')
  if (stop) return { error: stop, field: 'goal' }
  const off = target === null ? null : checkTarget(goal, body, target, units)
  if (off) return off
  if (p.sex != null && !oneOf(p.sex, ['female', 'male', 'other'])) return { error: 'Choose one of the options, or leave it out.', field: 'sex' }
  if (!oneOf(p.experience, ['new', 'some', 'regular'])) return { error: 'Choose how long you have trained.', field: 'experience' }
  if (!oneOf(p.kit, ['gym', 'dumbbells', 'none'])) return { error: 'Choose what you can use.', field: 'kit' }
  if (!Array.isArray(p.hurts) || !p.hurts.every(h => HURTS.includes(h))) return { error: 'Choose from the list what hurts.', field: 'hurts' }
  if (!Array.isArray(p.days) || !p.days.length || !p.days.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return { error: 'Choose at least one day to train.', field: 'days' }
  if (typeof p.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time)) return { error: 'Choose a time to train.', field: 'time' }
  if (typeof p.lang !== 'string' || !Object.hasOwn(LANGS, p.lang)) return { error: 'Choose a language.', field: 'lang' }
  return { ok: { goal, ...body, sex: (p.sex ?? null) as Profile['sex'], targetKg: target, experience: p.experience as Profile['experience'], kit: p.kit as Profile['kit'], hurts: HURTS.filter(h => (p.hurts as string[]).includes(h)), days: [...new Set(p.days as number[])].sort(), time: p.time, lang: p.lang as Lang, units } }
}
