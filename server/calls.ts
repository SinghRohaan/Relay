// One call with Relay, turn by turn: sound in, words, a label from the model, our own rules, a sentence back.
// Taps, typed words and speech all end up as the same Move, so a call works the same without a microphone or a key.
//
// POST /calls            { kind, meet? }                                         -> Turn
// POST /calls/:id/turn   { n, choice } or { n, text }, or a form with n, audio   -> Turn
// GET  /calls/:id/audio?n=   the spoken line of that turn, as WAV
// POST /calls/:id/end    POST /ring/decline
import type { Context, Hono } from 'hono'
import { waitUntil } from '@vercel/functions'
import type { Lang, Meet, Profile, Settings, Workout } from '../shared/api.ts'
import { makePlan } from '../shared/plan.ts'
import { signedIn, type Env } from './auth.ts'
import { all, atomic, dayIn, hold, id, letGo, one, run, setToday, sha, user, type UserRow } from './db.ts'
import { line, type Fill, type LineKey } from './lines.ts'
import { change, decide, declineRing, load, notToday, reply, settle, start, todaysMeet, view, type Now, type Plan } from './meets.ts'
import { hasKey, hear, SarvamError, speak, translate, understand, weigh, weighNote, type Meaning } from './sarvam.ts'
import { areFriends, friendsOf, settingsOf } from './social.ts'
import { clock, hhmm, isTime, mins, nowIn, parseTime } from './times.ts'

/** In any 24 hours. A voice turn costs about 0.3 rupees, and a translated message about 0.2 more, so one person stays under about 25 and everyone together under about 200. */
export const LIMIT = { calls: 15, turns: 80, everyone: 700 }
const LONGEST = 16 // seconds of sound in one turn. The page stops at 12; Sarvam takes up to 30
const TURNS = 24 // a call that goes on longer than this ends

export type Choice = { id: string; label: string }
/** What the page shows and plays next. `listen` means Relay waits for speech; taps always work. */
export type Turn = {
  call: string; n: number; you: { text: string; en: string | null } | null; text: string; en: string | null; lang: Lang; choices: Choice[]
  voice: boolean; listen: boolean; over: boolean; danger: boolean; note: string | null; meet: Meet | null
}
type Stage = 'today' | 'push' | 'when' | 'confirm' | 'ask' | 'plan' | 'invite' | 'counter' | 'note'
export type Call = {
  kind: 'checkin' | 'invite' | 'counter'; day: string; state: 'ringing' | 'live' | 'over'; seen: number; n: number; misses: number; lang: Lang
  stage: Stage; back: Stage /** where to go once a time is confirmed */; near: string /** the time being discussed */; pick: string | null; short: boolean; meet: string | null; soft?: boolean /** already asked once if a half-hearted yes was a yes */
  q: string /** the last question in English, for the model */; last: Turn | null; names: string[]
}
type Row = { id: string; user: string; meet: string | null; at: number; json: string }
export type Move = { act: 'yes' | 'no' | 'time' | 'keep' | 'alone' | 'who' | 'cancel' | 'danger' | 'unclear'; time?: string; who?: string[]; tapped?: boolean; soft?: boolean /** Prism doubts this was a real yes. */ }
type Say = { key: LineKey; then?: LineKey /** a second sentence */; fill?: Fill; stage?: Stage; choices?: Choice[]; over?: boolean; listen?: boolean }

// ---- understanding without a model: used for typed words, for danger, and when the model can't be reached ----
const some = (words: string) => new RegExp(`(?:^|[\\s,.!?।'"])(?:${words})(?=$|[\\s,.!?।'"])`, 'iu')
const DANGER = /chest (?:pain|hurt|tight|pressure)|chest is (?:hurt|pain|tight)|pain in (?:my |the )?chest|heart (?:attack|pain)|faint|passed? out|passing out|black(?:ed|ing)? ?out|dizz|breathless|short of breath|(?:can'?t|cannot|trouble|hard to|difficult\w*) breath|chakkar|behosh|saa?ns (?:nahi|phool|lene)|s[ei]+ne? me[in]* dard|(?:सीने|छाती|छातीत)[^.।]*(?:दर्द|दुख)|सा[ँं]स (?:नहीं|नही|फूल|लेने)|श्वास|दम लाग|चक्कर|बेहोश|बेशुद्ध|(?:நெஞ்சு|மார்பு)[^.]*வலி|நெஞ்சுவலி|மூச்சு|மயக்க|ఛాతీ|గుండె నొప్పి|ఊపిరి|కళ్ళు తిరుగు|స్పృహ|ಎದೆ ?ನೋವು|ಉಸಿರು|ತಲೆ ?ಸುತ್ತ|നെഞ്ചുവേദന|നെഞ്ച് ?വേദന|ശ്വാസം|തലകറ|ബോധം|বুকে[^।.]*ব্যথা|শ্বাস|মাথা ঘুর|অজ্ঞান|છાતી[^.]*દુ|શ્વાસ|ચક્કર|બેભાન|ਛਾਤੀ[^।.]*ਦਰਦ|ਸਾਹ (?:ਨਹੀਂ|ਲੈਣ|ਚੜ੍ਹ)|ਚੱਕਰ|ਬੇਹੋਸ਼/iu
const ALONE = some("alone|by myself|on my own|solo|just me|akele|akela|akeli|अकेले|अकेला|अकेली|एकटा|एकटी|एकटाच|தனியா|தனியாக|ఒక్కడినే|ఒక్కదాన్నే|ఒంటరిగా|ಒಬ್ಬನೇ|ಒಬ್ಬಳೇ|ಒಬ್ಬರೇ|ഒറ്റയ്ക്ക്|একা|একাই|એકલા|એકલો|એકલી|ਇਕੱਲਾ|ਇਕੱਲੀ|ਇਕੱਲੇ")
const KEEP = some('keep|stick (?:to|with)|same time|wahi time|वही (?:टाइम|समय)|அதே நேரம்')
const NO = some("no|nope|nah|not|can'?t|cannot|won'?t|don'?t|skip|busy|nahi|nahin|nai|नहीं|नही|नको|नाही|इल्ला|illa|venda|vendam|mudiyadhu|இல்லை|இல்ல|வேண்டாம்|வேணாம்|முடியாது|முடியல|లేదు|వద్దు|కాదు|కుదరదు|ಇಲ್ಲ|ಬೇಡ|ಆಗಲ್ಲ|ಆಗೋದಿಲ್ಲ|ഇല്ല|വേണ്ട|പറ്റില്ല|না|নাহ|পারব না|ના|નહીં|નહિ|ਨਹੀਂ|ਨਾ")
const YES = some("yes|yeah|yep|yup|ya|sure|ok|okay|okey|fine|done|works|perfect|great|cool|coming|i'?m in|count me in|let'?s go|haan|han|haa|ha|haanji|ji|chalega|chalo|chal|theek|thik|aama|amaam|seri|sari|sariya|avunu|sare|haudu|howdu|हाँ|हां|हा|जी|हो|चलेगा|चलेल|चलो|चल|ठीक|पक्का|ஆமா|ஆமாம்|சரி|ஓகே|வரேன்|வர்றேன்|అవును|సరే|ఓకే|వస్తాను|ಹೌದು|ಸರಿ|ಓಕೆ|ಬರ್ತೀನಿ|അതെ|ശരി|ഓകെ|വരാം|হ্যাঁ|হ্যা|ঠিক|আচ্ছা|চলবে|હા|સારું|ચાલશે|ઠીક|ਹਾਂ|ਠੀਕ|ਚੱਲੇਗਾ|ਜੀ")
const EVERYONE = some('all|everyone|everybody|both|sab|sabko|dono|सब|सबको|दोनों|सगळे|दोघे|எல்லாரும்|எல்லார்|ரெண்டு பேரும்|అందరిని|అందరూ|ఇద్దరిని|ಎಲ್ಲರನ್ನ|ಎಲ್ಲರೂ|ಇಬ್ಬರನ್ನ|എല്ലാവരും|രണ്ടുപേരും|সবাইকে|সবাই|দুজনকে|બધાને|બંનેને|ਸਭ|ਸਾਰਿਆਂ|ਦੋਵਾਂ')
const ANOTHER_DAY = some("tomorrow|day after|next week|kal|naalaikku|naalai|कल|उद्या|நாளை|நாளைக்கு|రేపు|ನಾಳೆ|നാളെ|কাল|আগামীকাল|કાલે|કાલ|ਕੱਲ੍ਹ|ਕੱਲ")
/** A question back, such as "who else is coming?", has a yes-word in it and isn't one. */
const ASKS = /[?？]\s*$|^[^\p{L}\p{M}]*(?:why|who|what|when|where|how|which|kyu?n|kyo|kaun|kab|kahan|kya|क्यों|कौन|कब|कहाँ|क्या)(?![\p{L}\p{M}])/iu
/** A plain reading of what was said. Danger wins, then going alone, then no, then yes. */
export const plainly = (s: string): Meaning['intent'] => {
  const rest = s.replace(/^\s*(?:no|nope|nah|nahi|nahin|नहीं|नही)[\s,.!]+/iu, '') // "no, keep seven" keeps it, "I can't keep up" doesn't
  return DANGER.test(s) ? 'danger' : ALONE.test(s) ? 'alone' : KEEP.test(rest) && !NO.test(rest) ? 'keep' : NO.test(s) ? 'no' : YES.test(s) && !ASKS.test(s) ? 'yes' : 'unclear'
}
/** Answers that leave it open. Used only when Prism isn't there to judge. */
const MAYBE = some("maybe|perhaps|probably|might|we'?ll see|let'?s see|let me (?:see|check)|i'?ll (?:try|see)|shayad|dekht[aei](?: hai| hain| hoon| hu)?|dekhenge|koshish(?: karunga| karungi)?|शायद|देखते हैं|देखता हूँ|देखती हूँ|देखेंगे|कोशिश|बघू|बघतो|बघते|कदाचित|பார்க்கலாம்|பாக்கலாம்|చూద్దాం|చూస్తాను|ನೋಡೋಣ|ನೋಡ್ತೀನಿ|നോക്കാം|দেখি|দেখা যাক|જોઈએ|ਦੇਖਦੇ ਹਾਂ|ਸ਼ਾਇਦ")
/** "Nothing to pass on", for when Prism isn't there. */
const NOTHING = /^[^\p{L}\p{M}]*(?:(?:bas|बस)[^\p{L}\p{M}]*$|nothing|none|that'?s (?:all|it)|all good|no message|kuch nahin?|कुछ नहीं|काही नाही|ஒன்னும் இல்ல|ஒன்றும் இல்லை|ఏమీ లేదు|ಏನೂ ಇಲ್ಲ|ഒന്നുമില്ല|কিছু না|কিছু নেই|કંઈ નહીં|ਕੁਝ ਨਹੀਂ)(?![\p{L}\p{M}])/iu

/** From DODGING on a yes gets one more question, from DANGEROUS on the call stops. Picked by trying 52 sample replies in ten languages: this got 51 of them right. */
export const DODGING = 0.5, DANGEROUS = 0.8
/** The places where a yes books someone. */
const BINDS: Stage[] = ['invite', 'confirm', 'counter']

/** Turns words into a Move. The clock time comes from our own parser; the model's is used only when ours found none, and every spoken time is said back first. */
export function toMove(said: string, m: Meaning | null, near: string, now: Now, friends: { id: string; name: string }[] = []): Move {
  if (DANGER.test(said) || m?.intent === 'danger') return { act: 'danger' }
  const intent = m?.intent ?? plainly(said), found = parseTime(said, mins(near), now.min), time = found ? hhmm(found.at) : intent === 'time' ? m?.time ?? null : null
  if (intent === 'alone') return { act: 'alone' }
  if (ANOTHER_DAY.test(said)) return { act: 'no' } // a call only settles today
  if (time) return time === near && intent === 'no' ? { act: 'no' } : { act: 'time', time, soft: time === near && intent === 'unclear' } // "why 7?" names the time and agrees to nothing
  if (friends.length) { // whom to call is matched against the list itself
    const who = friends.filter(f => some(f.name.split(' ')[0].replace(/[^\p{L}\p{M}\p{N}]/gu, '\\$&')).test(said)).map(f => f.id); if (who.length && intent !== 'no') return { act: 'who', who }
    if (EVERYONE.test(said) && intent !== 'no') return { act: 'who', who: friends.map(f => f.id) }
    if (intent === 'yes' && said.trim().split(/\s+/).length > 4) return { act: 'unclear' } // a longer yes may leave someone out
  }
  return { act: intent === 'time' ? 'unclear' : intent }
}

// ---- the conversation ----
type Room = { me: UserRow; set: Settings; now: Now; at: number; friends: { id: string; name: string }[] }
const other: Choice = { id: 'other', label: 'Another time' }, tap = (t: string, label = clock(t)): Choice => ({ id: 't:' + t, label })
const after = (t: string, ...by: number[]) => by.map(b => mins(t) + b).filter(x => x < 1440).map(x => tap(hhmm(x)))
const profile = (u: UserRow): Profile | null => u.profile ? JSON.parse(u.profile) : null
function slots(r: Room) { const p = profile(r.me)?.time, base = p && mins(p) > r.now.min + 5 ? mins(p) : Math.ceil((r.now.min + 15) / 30) * 30; return [0, 30, 60].map(x => base + x).filter(x => x < 1440).map(x => tap(hhmm(x))) }
/** Today's muscles, from the same plan the app shows. */
function title(me: UserRow, day: string, short: boolean) {
  const p = profile(me); if (!p) return 'Training'
  const mine = all<{ day: string; at: number; json: string }>('SELECT day, at, json FROM workouts WHERE user = ? ORDER BY day DESC, at DESC LIMIT 400', me.id).map(w => ({ ...JSON.parse(w.json), day: w.day, at: w.at }) as Workout)
  const t = makePlan(mine, p, day, short).title; return t === 'Rest' ? 'Training' : t
}
const nameOf = (uid: string) => user(uid)?.name ?? 'A friend'
const others = (m: Plan, me: string) => [...(m.host === me ? [] : [m.host]), ...m.people.filter(p => p.id !== me && p.answer === 'yes').map(p => p.id)].map(nameOf)
const noteOf = (m: Plan) => m.people.find(p => p.id === m.ask?.who)?.note?.text
const askWhen = (r: Room, key: LineKey = 'when'): Say => ({ key, stage: 'when', choices: [...slots(r), other] })
const invite = (m: Plan, key: LineKey, r: Room): Say => ({ key, fill: { me: r.me.name, who: nameOf(m.host), t: m.time, title: m.title }, stage: 'invite', choices: [{ id: 'yes', label: `${clock(m.time)} works` }, ...after(m.time, 15, 30), other, { id: 'no', label: "Can't today" }] })
const counter = (m: Plan): Say => ({ key: noteOf(m) ? 'counterNote' : 'counter', fill: { who: nameOf(m.ask!.who), t: m.ask!.time, say: noteOf(m) }, stage: 'counter', choices: [{ id: 'yes', label: `${clock(m.ask!.time)} works` }, { id: 'keep', label: `Keep ${clock(m.time)}` }, other, { id: 'alone', label: 'Go alone' }] })

/** How things stand for the host, as the next thing to say. */
function standing(m: Plan, me: string, key: LineKey): Say {
  if (m.status === 'deal') return { key: 'deal', fill: { t: m.time, names: others(m, me) }, over: true }
  if (m.status === 'alone') return { key: m.closed ? 'alone' : 'nobody', fill: { title: m.title }, over: true }
  if (m.ask) return counter(m)
  return { key, fill: { t: m.time, names: m.people.filter(p => p.answer === 'asking' || p.answer === 'ringing' || p.answer === 'talking').map(p => nameOf(p.id)) }, over: true }
}
function afterAnswer(m: Plan, me: string): Say {
  const p = m.people.find(x => x.id === me)
  if (!p || p.answer === 'out' || p.answer === 'noanswer') return { key: 'out', over: true }
  if (m.status === 'deal') return p.time && p.time > m.time ? { key: 'join', fill: { start: m.time, t: p.time }, over: true } : { key: 'deal', fill: { t: m.time, names: others(m, me) }, over: true }
  return { key: 'check', fill: { t: p.time ?? m.time, who: nameOf(m.host) }, over: true }
}

/** The first thing Relay says. */
function opening(c: Call, r: Room): Say {
  const uid = r.me.id
  if (c.kind === 'checkin') { // you called: answer with what matters most right now
    const t = todaysMeet(uid, c.day, r.at), m = t && load(t.id, r.at), p = m?.people.find(x => x.id === uid)
    if (m && !m.closed && m.status !== 'off') {
      if (p && (p.answer === 'asking' || p.answer === 'ringing' || p.answer === 'noanswer')) { c.kind = 'invite'; c.meet = m.id } else if (m.host === uid && m.ask) { c.kind = 'counter'; c.meet = m.id }
      else if (m.host === uid && m.status === 'open') { c.meet = m.id; return standing(m, uid, 'waiting') }
      else if (m.host === uid || p?.answer === 'yes') { c.meet = m.id; return { key: 'plan', fill: { t: p?.time ?? m.time }, stage: 'plan', choices: [{ id: 'yes', label: 'All good' }, { id: 'cancel', label: m.host === uid ? 'Call it off' : "I can't make it" }] } }
    }
  }
  if (c.kind === 'checkin') {
    const done = friendsOf(r.me, r.at).find(f => f.trainedToday), first = slots(r)[0]
    return { key: done ? 'hiFriend' : 'hi', fill: { me: r.me.name, who: done?.name }, stage: 'today', choices: [{ id: 'yes', label: 'Yes' }, ...(first ? [tap(first.id.slice(2), `Yes, at ${first.label}`)] : []), { id: 'no', label: 'Not today' }] }
  }
  if (c.kind === 'invite') {
    let again = false
    const res = change(c.meet!, m => { const p = m.people.find(x => x.id === uid)!; again = p.asked.length > 1 || p.counters > 0; if (m.status === 'off' || m.closed) return 'gone'; if (p.answer !== 'yes' && p.answer !== 'counter' && p.answer !== 'out') { p.answer = 'talking'; p.rung = r.at } return null }, r.at)
    return 'error' in res ? { key: 'changed', over: true } : invite(res.meet, again ? 'inviteAgain' : 'invite', r)
  }
  const res = change(c.meet!, m => { const b = m.ask ?? m.tell; if (b) { b.rung ??= r.at; b.done = true } return null }, r.at)
  return 'error' in res || res.meet.status === 'off' ? { key: 'changed', over: true } : standing(res.meet, uid, 'waiting')
}

const past = (r: Room): Say => ({ key: 'past', choices: [...slots(r), other] })
/** A time was chosen, by tap or confirmed aloud. This is the only place a spoken time turns into a decision. */
function chosen(c: Call, r: Room, t: string): Say {
  if (mins(t) <= r.now.min) return c.kind === 'checkin' ? { ...past(r), stage: 'when' } : { ...past(r), stage: c.kind }
  if (c.kind === 'checkin') {
    c.pick = c.near = t
    if (!r.friends.length) return solo(c, r)
    const some = r.friends.slice(0, 5)
    return { key: 'ask', fill: { t, names: some.map(f => f.name) }, stage: 'ask', choices: [{ id: 'all', label: some.length > 1 ? 'Ask all of them' : `Ask ${some[0].name}` }, ...(some.length > 1 ? some.map(f => ({ id: 'f:' + f.id, label: f.name })) : []), { id: 'alone', label: 'Go alone' }] }
  }
  if (c.kind === 'invite') {
    const res = change(c.meet!, (m, now) => reply(m, r.me.id, t === m.time ? 'yes' : 'counter', t, now), r.at)
    if ('meet' in res) return afterAnswer(res.meet, r.me.id)
    const m = load(c.meet!, r.at); return m && m.status === 'deal' && !m.closed ? invite(m, 'inviteAgain', r) : { key: 'changed', over: true }
  }
  const m = load(c.meet!, r.at), how = m?.ask?.time === t ? 'accept' : m?.ask && m.time === t ? 'keep' : 'time', res = change(c.meet!, (x, now) => decide(x, how, t, now), r.at)
  return 'error' in res ? { key: 'changed', over: true } : standing(res.meet, r.me.id, how === 'keep' ? 'kept' : 'move')
}
function solo(c: Call, r: Room): Say {
  const m = start(r.me, { friends: [], from: c.pick!, to: c.pick!, title: title(r.me, c.day, c.short), short: c.short }, r.at)
  if (typeof m === 'string') return { key: 'changed', over: true }
  c.meet = m.id; return { key: 'alone', fill: { title: m.title }, over: true }
}
function invites(c: Call, r: Room, who: string[]): Say {
  const m = start(r.me, { friends: who.filter(f => r.friends.some(x => x.id === f)).slice(0, 5), from: c.pick!, to: c.pick!, title: title(r.me, c.day, c.short), short: c.short }, r.at)
  if (typeof m === 'string') return { key: 'changed', over: true }
  c.meet = m.id; return { key: 'calling', fill: { names: m.people.map(p => nameOf(p.id)) }, over: true }
}
const decided = (c: Call, r: Room, choice: 'accept' | 'keep' | 'alone', key: LineKey): Say => {
  const res = change(c.meet!, (m, now) => decide(m, choice, null, now), r.at); return 'error' in res ? { key: 'changed', over: true } : standing(res.meet, r.me.id, key)
}

/** The whole conversation: where we are, what they meant, what Relay does and says. */
export function step(c: Call, mv: Move, r: Room): Say {
  if (mv.act === 'danger') { notToday(r.me, r.at); return { key: 'safety', over: true } } // nobody expects them today, and nothing asks again
  if (mv.act === 'unclear') return ++c.misses < 2 ? { key: 'retry' } : { key: 'tap', listen: false }
  if ((c.stage === 'invite' || c.stage === 'counter') && (mv.act === 'yes' || mv.act === 'keep' || (c.stage === 'counter' && mv.act === 'no'))) { // the time may have moved while they were thinking: an answer only counts for the time they heard
    const m = load(c.meet!, r.at), t = c.stage === 'counter' ? m?.ask?.time : m?.time
    if (m && t && t !== c.near && !m.closed && m.status !== 'off') { c.soft = false; return c.stage === 'counter' ? counter(m) : invite(m, 'inviteAgain', r) }
  }
  if (mv.soft && BINDS.includes(c.stage) && (mv.act === 'yes' || (mv.act === 'keep' && c.stage === 'invite') || (mv.act === 'time' && mv.time === c.near))) { if (c.soft) return { key: 'tap', listen: false }; c.soft = true; return { key: 'firm', fill: { t: c.near } } } // a polite yes books nobody
  c.soft = false
  const say = next(c, mv, r); if (say.over && say.key === 'rest') notToday(r.me, r.at); else if (say.over && c.kind === 'invite' && (say.key === 'deal' || say.key === 'join' || say.key === 'check')) setToday(r.me, { said: 'in' }, r.at)
  if (say.over && c.kind === 'invite' && say.key === 'check') return { ...say, then: 'note', over: false, stage: 'note', choices: [{ id: 'no', label: "No, that's all" }] } // the answer is already in; this only adds to it
  if (say.key !== 'retry') c.misses = 0
  else if (++c.misses >= 2) return { key: 'tap', listen: false }
  return say
}
function next(c: Call, mv: Move, r: Room): Say {
  if (mv.act === 'time' && c.stage !== 'plan') {
    const t = mv.time!, asked = c.stage === 'invite' || c.stage === 'counter' || c.stage === 'confirm' || c.stage === 'ask'
    if (mv.tapped || (asked && t === c.near) || (c.stage === 'counter' && t === load(c.meet!, r.at)?.time)) return chosen(c, r, t)
    if (mins(t) <= r.now.min) return { ...past(r), stage: c.kind === 'checkin' ? 'when' : c.kind }
    if (c.stage !== 'confirm') c.back = c.stage === 'invite' || c.stage === 'counter' ? c.stage : 'when'
    c.pick = c.near = t; if (c.stage === 'push') c.short = true
    return { key: 'confirm', fill: { t }, stage: 'confirm', choices: [{ id: 'yes', label: `Yes, ${clock(t)}` }, other, { id: 'no', label: 'No' }] }
  }
  switch (c.stage) {
    case 'today': case 'push':
      if (mv.act === 'yes' || mv.act === 'alone') { if (c.stage === 'push') c.short = true; return askWhen(r) }
      if (mv.act === 'no') return c.stage === 'today' && r.set.push !== 'once' ? { key: 'push', stage: 'push', choices: [{ id: 'yes', label: '30 minutes' }, { id: 'no', label: 'Not today' }] } : { key: 'rest', over: true }
      break
    case 'when': if (mv.act === 'no') return { key: 'rest', over: true }; if (mv.act === 'yes') return askWhen(r); break
    case 'confirm':
      if (mv.act === 'yes') return chosen(c, r, c.pick!)
      if (mv.act === 'no') { const m = c.meet ? load(c.meet, r.at) : null; if (c.kind !== 'checkin' && m) c.near = c.kind === 'counter' ? m.ask?.time ?? m.time : m.time; return { ...askWhen(r, 'again'), stage: c.back, choices: m && c.kind === 'invite' ? invite(m, 'invite', r).choices : m?.ask ? counter(m).choices : [...slots(r), other] } }
      break
    case 'ask':
      if (mv.act === 'who') return mv.who!.length ? invites(c, r, mv.who!) : { key: 'askWho', listen: false }
      if (mv.act === 'yes') return invites(c, r, r.friends.slice(0, 5).map(f => f.id))
      if (mv.act === 'alone' || mv.act === 'no') return solo(c, r)
      break
    case 'note': return mv.act === 'yes' ? { key: 'go' } : { key: 'bye', over: true }
    case 'plan': {
      if (mv.act === 'yes' && mv.tapped) return { key: 'good', fill: { t: c.near }, over: true }
      if (mv.act === 'no') return { key: 'good', fill: { t: c.near }, over: true } // "Has anything changed?" "No."
      if (mv.act === 'cancel') {
        const res = change(c.meet!, (m, now) => m.host === r.me.id ? decide(m, 'cancel', null, now) : reply(m, r.me.id, 'out', null, now), r.at)
        return 'error' in res ? { key: 'changed', over: true } : { key: res.meet.host === r.me.id ? 'off' : 'out', over: true }
      }
      return { key: 'tap', listen: false } // calling something off is only ever a tap
    }
    case 'invite': {
      if (mv.act === 'yes' || mv.act === 'keep') { const m = load(c.meet!, r.at); return m ? chosen(c, r, m.time) : { key: 'changed', over: true } }
      if (mv.act === 'no' || mv.act === 'alone') { const res = change(c.meet!, (m, now) => reply(m, r.me.id, 'out', null, now), r.at); return { key: 'error' in res ? 'changed' : 'out', over: true } }
      break
    }
    case 'counter':
      if (mv.act === 'yes') return decided(c, r, 'accept', 'move')
      if (mv.act === 'keep' || mv.act === 'no') return decided(c, r, 'keep', 'kept')
      if (mv.act === 'alone') return decided(c, r, 'alone', 'alone')
  }
  return { key: 'retry' }
}

// ---- turns ----
/** The model sometimes hands someone's own words back as its acknowledgement. Said aloud, that sounds like mocking. */
const echoes = (ack: string, said: string) => { const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ''), a = flat(ack), b = flat(said); return !a || b.includes(a) || a.includes(b) }
const ACKS: LineKey[] = ['check', 'calling', 'when', 'ask', 'out', 'rest', 'push', 'move', 'kept']
/** Renders what Relay says, remembers it, and starts on the sound right away so the page rarely waits. */
function render(cid: string, c: Call, s: Say, r: Room, voice: boolean, you: Turn['you'], ack = '', note: string | null = null): Turn {
  if (s.stage) c.stage = s.stage
  const fill = s.fill ?? {}, tone = r.set.tone, both = (l: Lang, key = s.key) => line(key, l, fill, tone) + (s.then ? ' ' + line(s.then, l, fill, tone) : ''), words = both(c.lang), en = both('en-IN', s.key === 'counterNote' ? 'counter' : s.key)
  const m = c.meet ? load(c.meet, r.at) : null
  if (!s.over) {
    if (s.key !== 'retry' && s.key !== 'tap') c.q = line(s.then ?? (s.key === 'counterNote' ? 'counter' : s.key), 'en-IN', { ...fill, me: '', title: 'training', who: fill.who && 'A friend', names: fill.names?.length ? ['your friends'] : [] })
    if (s.stage === 'invite' && m) c.near = m.time
    if (s.stage === 'counter' && m?.ask) c.near = m.ask.time
    if (s.stage === 'plan' && fill.t) c.near = fill.t
  } else { c.state = 'over'; release(c, r) }
  const lead = ack && ACKS.includes(s.key) && (c.lang === 'en-IN' ? /^[\x20-\x7e]+$/ : /[^\x00-\u02ff]/).test(ack) ? ack + (/[।]/.test(words) ? '। ' : '. ') : '', text = lead + words
  const t: Turn = { call: cid, n: ++c.n, you, text, en: text === en || c.lang === 'en-IN' ? null : en, lang: c.lang, choices: s.over ? [] : s.choices ?? c.last?.choices ?? [], voice, listen: !s.over && s.listen !== false, over: !!s.over, danger: s.key === 'safety', note, meet: c.meet ? viewOf(c.meet, r.at, r.me.id) : null }
  c.last = t; c.seen = r.at; if (voice) { spend(r.me.id, cid); waitUntil(speak(text, c.lang).audio.catch(() => {})) } // the page asks for the sound next. Vercel would otherwise pause as soon as it has answered
  return t
}
const viewOf = (mid: string, at: number, uid: string) => { const m = load(mid, at); return m ? view(m, uid) : null }
/** Someone who hung up without answering counts as no answer, so nobody waits for them. */
function release(c: Call, r: { me: UserRow; at: number }) {
  if (c.kind === 'invite' && c.meet) change(c.meet, (m, now) => { const p = m.people.find(x => x.id === r.me.id); if (p?.answer !== 'talking') return 'fine'; p.answer = 'noanswer'; settle(m, now); return null }, r.at)
}
/** What was used in the last day. Kept apart from the calls and without a name, so deleting an account doesn't hand out fresh credits. */
export const spend = (uid: string, call: string) => { run('DELETE FROM spent WHERE at < ?', Date.now() - 86400000); run('INSERT INTO spent VALUES (?,?,?)', Date.now(), sha(uid), call) }
const used = (uid?: string) => one<{ calls: number; turns: number }>(`SELECT COUNT(DISTINCT call) calls, COUNT(*) turns FROM spent WHERE at > ?${uid ? ' AND who = ?' : ''}`, Date.now() - 86400000, ...(uid ? [sha(uid)] : []))!
/** Whether this call may still use Sarvam, and what to tell the person when it may not. */
export function allowed(uid: string, fresh: boolean): { voice: boolean; note: string | null } {
  if (!hasKey()) return { voice: false, note: 'Voice is off right now. You can tap or type.' }
  const mine = used(uid), full = mine.calls >= LIMIT.calls + (fresh ? 0 : 1) || mine.turns >= LIMIT.turns
  if (full) return { voice: false, note: "You've used today's voice calls. You can still tap or type." }
  return used().turns >= LIMIT.everyone ? { voice: false, note: 'Voice is resting for today. You can still tap or type.' } : { voice: true, note: null }
}
const TROUBLE: Record<string, string> = { key: "The Sarvam key isn't working, so voice is off. You can tap or type.", credits: 'The Sarvam credits have run out, so voice is off. You can tap or type.' }

/** What someone said is only kept while the call is on. */
const saveCall = (cid: string, c: Call) => run('UPDATE calls SET json = ?, meet = ? WHERE id = ?', JSON.stringify(c.state === 'over' && c.last ? { ...c, q: '', names: [], last: { ...c.last, you: null } } : c), c.meet, cid)
const find = (cid: string, uid: string) => { const r = one<Row>('SELECT * FROM calls WHERE id = ? AND user = ?', cid, uid); return r && { row: r, c: JSON.parse(r.json) as Call } }
const room = (me: UserRow, at = Date.now()): Room => ({ me, set: settingsOf(me), at, now: { at, min: nowIn(me.tz, at) }, friends: friendsOf(me, at).map(f => ({ id: f.id, name: f.name })) })
export const wavSeconds = (b: Uint8Array) => { const v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (i: number) => String.fromCharCode(...b.subarray(i, i + 4)); return b.length > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE' && v.getUint16(22, true) === 1 && v.getUint32(24, true) === 16000 && v.getUint16(34, true) === 16 ? (b.length - 44) / 32000 : 0 }
/** Puts a message into the host's language. If that fails they get it the way it was said. */
async function pass(c: Call, x: { text: string; from: Lang | null }, voice: boolean) {
  const host = user(load(c.meet!)?.host ?? ''), to = host && profile(host)?.lang || 'en-IN'
  const text = voice ? await translate(x.text, x.from, to).catch(() => x.text) : x.text; return { text, said: text === x.text ? null : x.text }
}
function close(cid: string, c: Call, me: UserRow) { if (c.state !== 'over') { const at = Date.now(); c.state = 'over'; c.seen = at; saveCall(cid, c); release(c, { me, at }) } }

/** Adds the call routes to the same app as the plans. A function, so the two files can use each other in any order. */
export function mountCalls(app: Hono<Env>) {
  const lost = (c: Context) => c.json({ error: 'This call has ended.' }, 410)

  app.post('/calls', signedIn, async c => {
    const b = await c.req.json().catch(() => null) as { kind?: unknown; meet?: unknown } | null, me = c.get('user'), at = Date.now(), kind = b?.kind, mid = typeof b?.meet === 'string' ? b.meet : null
    if (kind !== 'checkin' && kind !== 'invite' && kind !== 'counter') return c.json({ error: 'That kind of call does not exist.' }, 400)
    const m = mid ? load(mid, at) : null
    if (kind !== 'checkin' && !(m && (kind === 'counter' ? m.host === me.id : m.people.some(p => p.id === me.id) && areFriends(m.host, me.id)))) return c.json({ error: "That plan isn't here anymore." }, 404)
    return atomic(() => {
    for (const old of all<Row>("SELECT * FROM calls WHERE user = ? AND json_extract(json, '$.state') IN ('live', 'ringing')", me.id)) { const o = JSON.parse(old.json) as Call; if (o.state === 'live') close(old.id, o, me); else run('UPDATE calls SET json = ? WHERE id = ?', JSON.stringify({ ...o, state: 'over' }), old.id) }
    const r = room(me, at), { voice, note } = allowed(me.id, true), cid = id(), p = profile(me)
    const call: Call = { kind, day: dayIn(me.tz, at), state: 'live', seen: at, n: 0, misses: 0, lang: p?.lang ?? 'en-IN', stage: 'today', back: 'when', near: slots(r)[0]?.id.slice(2) ?? '19:00', pick: null, short: false, meet: kind === 'checkin' ? null : mid, q: '', last: null, names: r.friends.map(f => f.name) }
    run('INSERT INTO calls VALUES (?,?,?,?,?)', cid, me.id, call.meet, at, JSON.stringify(call))
    const t = render(cid, call, opening(call, r), r, voice, null, '', note); saveCall(cid, call); return c.json(t)
    })
  })

  app.post('/calls/:id/turn', signedIn, async c => {
    const me = c.get('user'), cid = c.req.param('id') ?? ''
    const form = /^multipart\//.test(c.req.header('content-type') ?? ''), b = await (form ? c.req.parseBody() : c.req.json()).catch(() => null) as Record<string, unknown> | null, n = Number(b?.n)
    const first = find(cid, me.id); if (!first) return lost(c)
    if (first.c.last && n === first.c.n - 1) return c.json(first.c.last) // the answer got lost on the way, so send it again
    if (first.c.state !== 'live') return lost(c)
    if (!b || n !== first.c.n) return c.json({ error: 'That came too late. Try again.' }, 409)
    const held = hold('call:' + cid); if (!held) return c.json({ error: 'One moment, still working on the last answer.' }, 409)
    try {
      const had = find(cid, me.id); if (had?.c.state !== 'live') return lost(c) // read again now that it's ours
      if (n !== had.c.n) return had.c.last && n === had.c.n - 1 ? c.json(had.c.last) : c.json({ error: 'That came too late. Try again.' }, 409)
      let mv: Move, you: Turn['you'] = null, ack = '', left: { text: string; from: Lang | null } | null = null, { voice, note } = allowed(me.id, false)
      const call = had.c, r0 = room(me), list = call.stage === 'ask' ? r0.friends.slice(0, 5) : [], said = typeof b.text === 'string' ? b.text.trim().slice(0, 200) : ''
      if (typeof b.choice === 'string') {
        const x = b.choice, okay = call.last?.choices.some(k => k.id === x) || (x.startsWith('t:') && call.last?.choices.some(k => k.id === other.id)); if (!okay) return c.json({ error: 'Choose one of the answers.' }, 400)
        if (x.startsWith('t:')) { if (!isTime(x.slice(2))) return c.json({ error: 'Pick a time.' }, 400); mv = { act: 'time', time: x.slice(2), tapped: true } }
        else mv = x === 'all' ? { act: 'who', who: list.map(f => f.id) } : x.startsWith('f:') ? { act: 'who', who: [x.slice(2)] } : { act: x as Move['act'], tapped: true }
        const label = call.last?.choices.find(k => k.id === x)?.label ?? clock(x.slice(2)); you = { text: label, en: null }
      } else {
        let text = said, spoke: Lang | null = null, meaning: Meaning | null = null, sure: { dodging?: number; none?: number; danger: number } | null = null, trouble: SarvamError | null = null
        if (form) {
          const f = b.audio, bytes = f instanceof File ? new Uint8Array(await f.arrayBuffer()) : new Uint8Array(), secs = wavSeconds(bytes)
          if (!secs || secs > LONGEST) return c.json({ error: "That recording can't be used. Tap an answer instead." }, 400)
          if (!voice) return atomic(() => { if (find(cid, me.id)?.c.state !== 'live') return lost(c); const t: Turn = { ...call.last!, voice, note, listen: false }; call.last = t; saveCall(cid, call); return c.json({ ...t }) })
          spend(me.id, cid); text = ''
          try {
            const h = await hear(bytes, ['Relay', ...call.names]); text = h.text; spoke = h.lang
            const words = text.split(/\s+/).length; if (h.lang && h.lang !== call.lang && h.sure >= 0.7 && words >= (h.lang === 'en-IN' ? 3 : 2)) call.lang = h.lang
          } catch (e) { trouble = e instanceof SarvamError ? e : new SarvamError('bad') }
        } else if (!text) return c.json({ error: 'Say or type something first.' }, 400)
        if (text && voice && !DANGER.test(text)) { // one model says what they meant, the other how sure that is. Either may fail: our own reading takes over
          if (call.stage === 'note') sure = await weighNote(text).catch(() => null)
          else [meaning, sure] = await Promise.all([understand(text, { question: call.q, time: call.near, now: hhmm(r0.now.min) }).catch(() => null), weigh(text, call.q).catch(() => null)])
        }
        if (trouble) {
          const off = TROUBLE[trouble.kind]
          return atomic(() => {
          if (find(cid, me.id)?.c.state !== 'live') return lost(c)
          const t: Turn = { ...call.last!, n: ++call.n, you: null, voice: !off, listen: !off, note: off ?? "That didn't come through. Say it again, or tap an answer." }; call.last = t; call.seen = Date.now(); saveCall(cid, call); return c.json(t)
          })
        }
        if (text && call.stage === 'note') { // whatever they say here is for their friend, unless it is only "no"
          mv = DANGER.test(text) || (sure?.danger ?? 0) >= DANGEROUS ? { act: 'danger' } : { act: 'no' }
          const words = text.split(/\s+/).length, plain = plainly(text)
          if (mv.act === 'no' && plain === 'yes' && words < 3) mv = { act: 'yes' } // they have one, so let them say it
          else if (mv.act === 'no' && !(words < 5 && (sure?.none === undefined ? (plain === 'no' && words < 4) || NOTHING.test(text) : sure.none >= 0.5))) left = { text, from: spoke } // a longer "no" has something in it: "no, just bring water"
        } else mv = !text ? { act: 'unclear' } : (sure?.danger ?? 0) >= DANGEROUS ? { act: 'danger' } : toMove(text, meaning, call.near, r0.now, list)
        if (sure?.dodging === undefined ? MAYBE.test(text) || (!meaning && call.stage === 'invite' && plainly(text) === 'keep') : sure.dodging >= DODGING) { mv.soft = true; if (mv.act === 'unclear' && BINDS.includes(call.stage)) mv.act = 'yes' } // "we'll see" was heard fine, so ask if it's a yes rather than "say that again". A soft yes books nobody
        you = text ? { text, en: meaning?.en && meaning.lang !== 'en-IN' && meaning.en.toLowerCase() !== text.toLowerCase() ? meaning.en : null } : null; ack = meaning && !echoes(meaning.ack, text) ? meaning.ack : ''
      }
      const letter = left && await pass(call, left, voice)
      return atomic(() => {
      if (find(cid, me.id)?.c.state !== 'live') return lost(c) // hung up while we were thinking
      if (letter) change(call.meet!, m => { const p = m.people.find(x => x.id === me.id); if (!p || p.answer === 'out') return 'gone'; p.note = letter; return null })
      const r = room(me)
      if (call.kind === 'invite' && call.meet) change(call.meet, m => { const p = m.people.find(x => x.id === me.id); if (p?.answer !== 'talking' && p?.answer !== 'noanswer') return 'fine'; p.answer = 'talking'; p.rung = r.at; return null }, r.at)
      const say = call.n >= TURNS ? { key: 'bye' as const, over: true } : letter ? { key: 'passed' as const, over: true } : step(call, mv, r)
      const t = render(cid, call, say, r, voice, you, ack, note); saveCall(cid, call); return c.json(t)
      })
    } finally { letGo('call:' + cid, held) }
  })

  app.get('/calls/:id/audio', signedIn, async c => {
    const had = find(c.req.param('id') ?? '', c.get('user').id), t = had?.c.last
    if (!t?.voice || t.n !== Number(c.req.query('n'))) return c.json({ error: 'There is no sound for this.' }, 404)
    try { const first = speak(t.text, t.lang), audio = await first.audio.catch(e => { if (first.fresh) throw e; return speak(t.text, t.lang).audio }); return c.body(audio as Uint8Array<ArrayBuffer>, 200, { 'content-type': 'audio/wav', 'cache-control': 'private, no-store' }) }
    catch (e) { const kind = e instanceof SarvamError ? e.kind : 'bad'; return c.json({ error: TROUBLE[kind] ?? "Relay's voice didn't come through. The words are on the screen." }, 502) }
  })

  app.post('/calls/:id/end', signedIn, c => atomic(() => { const had = find(c.req.param('id') ?? '', c.get('user').id); if (had) close(c.req.param('id') ?? '', had.c, c.get('user')); return c.json({ ok: true }) }))
  app.post('/ring/decline', signedIn, c => { declineRing(c.get('user').id); return c.json({ ok: true }) })
}
