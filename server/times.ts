// Clock times as people say them, in English and ten Indian languages, romanised or not. Minutes since midnight throughout.
// No model is involved: this is what turns "saade saat" or "ஏழரை" into 19:30.
export const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
export const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const isTime = (t: unknown): t is string => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
/** '19:30' as people read it: 7:30. */
export const clock = (t: string) => `${Number(t.slice(0, 2)) % 12 || 12}:${t.slice(3)}`
export const nowIn = (tz: string, at = Date.now()) => mins(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at))

// Dots under letters are typed in more than one way, so they are dropped on both sides before comparing.
const plain = (s: string) => s.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f\u093c\u09bc\u0a3c\u200b-\u200d]/g, '').replace(/[’‘]/g, "'")
const list = (s: string) => new Set(plain(s).split(/\s+/).filter(Boolean))
const table = (s: string) => new Map(plain(s).trim().split(/\s+/).flatMap(p => { const [n, w] = p.split('='); return w.split('|').map(x => [x, Number(n)] as [string, number]) }))

/** Whole words for hours. */
const HOURS = table(`1=one|ek|एक|এক|એક|ਇੱਕ|ਇਕ 2=two|do|दो|दोन|দুই|দু|બે|ਦੋ|rendu 3=three|teen|tin|तीन|তিন|ત્રણ|ਤਿੰਨ|ਤਿਨ|moonu 4=four|char|chaar|चार|চার|ચાર|ਚਾਰ|naalu|nalu
  5=five|paanch|panch|पांच|पाँच|पाच|পাঁচ|পাচ|પાંચ|ਪੰਜ|anju 6=six|chhe|che|chah|chhah|cheh|छह|छः|छे|छै|सहा|ছয়|ছ|છ|ਛੇ|aaru 7=seven|saat|sat|सात|সাত|સાત|ਸੱਤ|ਸਤ|ezhu|yezhu 8=eight|aath|aat|ath|आठ|আট|આઠ|ਅੱਠ|ਅਠ|ettu
  9=nine|nau|नौ|नऊ|নয়|ন|નવ|ਨੌਂ|ਨੌ|onbadhu|onbathu 10=ten|das|dus|दस|दहा|দশ|દસ|ਦਸ|pathu 11=eleven|gyarah|gyara|ग्यारह|अकरा|এগারো|এগারোটা|અગિયાર|ਗਿਆਰਾਂ 12=twelve|noon|barah|bara|बारह|बारा|বারো|બાર|ਬਾਰਾਂ`)
/** Words that carry their own half hour. */
const FIXED = table(`90=dedh|डेढ|दीड|দেড|દોઢ|ਡੇਢ 150=dhai|adhai|ढाई|अढाई|अडीच|আডাই|અઢી|ਢਾਈ 270=naalarai 330=anjarai 390=aararai 450=ezharai|ezhara|elarai|yezharai 510=ettarai 570=onbatharai 630=patharai|pathrai`)
/** Tamil, Telugu, Kannada and Malayalam glue the half and quarter onto the number, so these are stems and the rest of the word decides. */
const STEMS = [...table(`1=ஒன்ற|ஒண்ண|ఒకట|ಒಂದ|ഒന്ന 2=இரண்ட|ரெண்ட|రెండ|ಎರಡ|രണ്ട 3=மூன்ற|மூண|మూడ|ಮೂರ|മൂന്ന 4=நான்க|நால|నాలుగ|ನಾಲ್ಕ|നാല 5=ஐந்த|அஞ்ச|ఐద|అయిద|ಐದ|അഞ്ച 6=ஆற|ఆర|ಆರ|ആറ 7=ஏழ|ఏడ|ಏಳ|ഏഴ
  8=எட்ட|ఎనిమిద|ಎಂಟ|എട്ട 9=ஒன்பத|ஒம்பத|తొమ్మిద|ಒಂಬತ್ತ|ഒമ്പത|ഒൻപത 10=பத்த|పది|ಹತ್ತ|പത്ത 11=பதினொன்ற|பதினொண்ண|பதினோர|పదకొండ|ಹನ್ನೊಂದ|പതിനൊന്ന 12=பன்னிரண்ட|பன்னெண்ட|పన్నెండ|ಹನ್ನೆರಡ|പന്ത്രണ്ട`)].sort((a, b) => b[0].length - a[0].length)
const part = (s: string) => new RegExp(plain(s))
const GLUED: [RegExp, number][] = [[part('^(?:ரை|ര|[ుి]?న్నర|[ೂು]ವರೆ)'), 30], [part('^(?:ேகால|േകാ|[ుి]?(?:ంబావు|ంపావు)|[ೂು]ಕಾಲ)'), 15], [part('^(?:ேமுக்கால|േമുക്കാ|[ೂು]?ಮುಕ್ಕಾಲ)'), 45]]
const ends = new RegExp('^[\\p{M}]*(?:' + ['க்கு', 'க்கே', 'மணி.*', 'ంటికి', 'కి', 'కు', 'ಕ್ಕೆ', 'ಗೆ', 'ಗಂಟೆ.*', 'ന്', 'ക്ക്', 'മണി.*'].map(plain).join('|') + ')?$', 'u')
/** A word right after the hour in the languages above: seven, quarter. */
const LATER: [RegExp, number][] = [[part('^(?:கால்|కాలు|పావు|ಕಾಲು|കാൽ|kaal)'), 15], [part('^(?:முக்கால்|ముప్పావు|ಮುಕ್ಕಾಲು|മുക്കാൽ|mukkaal)'), 45], [part('^(?:அரை|ಅರ್ಧ|അര)$'), 30]]
const BEFORE: [Set<string>, number][] = [[list('saade sade saadhe sadhe sarhe saadey साढे साडे সাডে સાડા ਸਾਢੇ'), 30], [list('sava sawa savva सवा सव्वा সোযা সওযা সোয়া সওয়া સવા ਸਵਾ'), 15], [list('paune pone pauna पौने पावणे পৌনে પોણા ਪੌਣੇ'), -15]]
const GLUE = new RegExp('(' + ['साडे', 'साढे', 'सव्वा', 'पावणे', 'পৌনে', 'সাড়ে', 'সোয়া'].map(plain).join('|') + ')(?=\\p{L})', 'gu')
const OCLOCK = list(`baje bje bajay o'clock oclock mani manikku baja बजे वाजता वाजले बजकर মণি টা টায় வாசி மணி மணிக்கு గంటలకు గంటకు గంటలు ಗಂಟೆಗೆ ಗಂಟೆ മണിക്ക് മണി വാഗ്യേ વાગ્યે વાગે ਵਜੇ`)
const LEADS = list('at by after till until around about before past from by like say ke ko tak se @')
const TRAILS = list(`ke tak ko pe par se works okay ok fine sharp onwards kar chalega के तक को से पर க்கு மேல் மேல ਤੋਂ ਤੱਕ পরে પછી`)
const AM = part(`(?:^|\\s)(?:a\\.m|morning|subah|savere|kaalai|सुबह|सवेरे|सकाळी|காலை|ఉదయం|ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ|രാവിലെ|সকাল|સવાર|ਸਵੇਰ)`)
const PM = part(`(?:^|\\s)(?:pm|p\\.m|evening|tonight|night|afternoon|shaam|sham|raat|dopahar|maalai|शाम|रात|दोपहर|संध्याकाळ|दुपार|மாலை|இரவு|மதியம்|సాయంత్ర|రాత్రి|మధ్యాహ్న|ಸಂಜೆ|ರಾತ್ರಿ|ಮಧ್ಯಾಹ್ನ|വൈക|രാത്രി|ഉച്ച|সন্ধ্যা|রাত|বিকেল|দুপুর|સાંજ|રાત|બપોર|ਸ਼ਾਮ|ਰਾਤ|ਦੁਪਹਿਰ)`)
const NOT_AFTER = list(`nahi nahin nai mat not no doesn't dont don't won't can't cannot isn't impossible early late नहीं नही नको नाही முடியாது வேண்டாம் கஷ்டம் కాదు వద్దు కుదరదు ಆಗಲ್ಲ ಬೇಡ പറ്റില്ല വേണ്ട না નહીં નહિ ਨਹੀਂ`)
const NOT_BEFORE = list("not can't cannot don't won't no never")
const SKIP = list("is am are at do make it to be ho too bit bhi toh ka will would the a for me")
const UNITS = part('^(?:min|mins|minute|minutes|hour|hours|hr|hrs|ghante|ghanta|kg|kgs|kilo|kilos|sets?|reps?|days?|people|%|मिनट|मिनिट|घंट|நிமி|నిమి|ನಿಮಿ|മിനി|মিনিট|મિનિટ|ਮਿੰਟ)')
const FILLER = list(`ok okay yes yeah yep ya haan han ha ji sure make it let's lets do kar le lo karo karte hain chalo chal bhai yaar da machan please pls maybe hmm um uh a the is fine good works for me i am i'm im stuck can only but then so`)
/** Everyday words that also happen to be numbers. They only count next to "baje" and the like. */
const SHY = list('one do ek sat das bara che ath tin एक दो ఒకట ஒரு')
const EN_MIN: Record<string, number> = { thirty: 30, fifteen: 15, 'forty-five': 45, fortyfive: 45, forty: 40, twenty: 20, ten: 10, 'fifty': 50, five: 5 }
const DIGITS = /[०-९০-৯੦-੯૦-૯௦-௯౦-౯೦-೯൦-൯]/g

type Found = { h: number; m: number; from: number; to: number; strong: boolean }
/**
 * The time someone said, or null when there is none. `near` is the time being discussed and settles morning or evening;
 * `now` keeps the answer in the future when it can be. More than one time makes `sure` false.
 */
export function parseTime(said: string, near: number, now = 0): { at: number; sure: boolean } | null {
  const text = plain(said.slice(0, 300)).replace(DIGITS, d => String(d.codePointAt(0)! % 16 - 6 < 0 ? 0 : (d.codePointAt(0)! & 15) - 6))
    .replace(GLUE, '$1 ').replace(/(\d)\s*(am|pm|a\.m\.?|p\.m\.?)(?![a-z])/g, (_, d, x) => `${d} ${x[0]}m`).replace(/(\d)\s*(?:h|hrs)(?![a-z])/g, '$1')
    .replace(/(\d{1,2})\s*[:.]\s*(\d{2})(?!\d)/g, '$1:$2').replace(/(^|\s)([01]?\d|2[0-3])([0-5]0|15|45)(?=\s|$|[.,?!])/g, (a, s, h, m) => Number(h) ? `${s}${h}:${m}` : a)
    .replace(/(\d)(?=[^\d\s:.,?!%])/g, '$1 ').replace(/forty[\s-]five/g, 'fortyfive')
  const later = relative(text, near, now); if (later !== null) return { at: later, sure: true }
  const w = (text.match(/\d{1,2}:\d{2}|[\p{L}\p{M}\d'@%-]+|[.,;?!।]/gu) ?? []), stop = (i: number) => w[i] === undefined || /^[.;?!।]$/.test(w[i])
  const number = (i: number): { n: number; m: number; glued: boolean } | null => {
    const x = w[i]; if (x === undefined) return null
    if (/^\d{1,2}$/.test(x)) return Number(x) >= 1 && Number(x) <= 23 ? { n: Number(x), m: 0, glued: false } : null
    const bn = plain(x).match(new RegExp('^(.+?)(?:' + ['টায়', 'টার', 'টা', 'টে', 'ला', 'ે'].map(plain).join('|') + ')$'))
    const n = HOURS.get(x); if (n) return { n, m: 0, glued: false }
    if (bn && HOURS.has(bn[1])) return { n: HOURS.get(bn[1])!, m: 0, glued: true }
    for (const [stem, h] of STEMS) if (x.startsWith(stem)) { const rest = x.slice(stem.length), f = GLUED.find(([r]) => r.test(rest)); if (f) return { n: h, m: f[1], glued: true }; return ends.test(rest) ? { n: h, m: 0, glued: false } : null }
    return null
  }
  const found: Found[] = []
  for (let i = 0; i < w.length; i++) {
    const x = w[i], exact = x.match(/^(\d{1,2}):(\d{2})$/)
    if (exact) { if (Number(exact[1]) < 24 && Number(exact[2]) < 60) found.push({ h: Number(exact[1]), m: Number(exact[2]), from: i, to: i, strong: true }); continue }
    if (FIXED.has(x)) { const v = FIXED.get(x)!; found.push({ h: Math.floor(v / 60), m: v % 60, from: i, to: i, strong: v > 200 || OCLOCK.has(w[i + 1]) }); continue }
    const before = BEFORE.find(([s]) => s.has(x)), next = number(i + 1)
    if (before && next) { found.push(at(next.n, before[1], i, i + 1)); i++; continue }
    if (/^(half|quarter|ten|five|twenty|\d{1,2})$/.test(x) && /^(past|to|after|til|till)$/.test(w[i + 1] ?? '')) {
      const d = x === 'half' ? 30 : x === 'quarter' ? 15 : EN_MIN[x] ?? Number(x), to = /^t/.test(w[i + 1]), h = number(i + 2)
      if (h && (x === 'half' || x === 'quarter' || d >= 5)) { found.push(at(h.n, to ? -d : d, i, i + 2)); i += 2; continue }
      if (!h && (x === 'half' || x === 'quarter')) { // "quarter past" on its own: the hour being discussed
        const best = [-60, 0, 60].map(k => Math.floor(near / 60) * 60 + k + (to ? -d : d)).sort((a, b) => Math.abs(a - near) - Math.abs(b - near) || b - a)[0]
        found.push({ h: Math.floor(best / 60) || 24, m: best % 60, from: i, to: i + 1, strong: true }); i++; continue
      }
    }
    const n = number(i); if (!n) continue
    let m = n.m, to = i, strong = n.glued
    const min = EN_MIN[w[i + 1]], tail = LATER.find(([r]) => r.test(w[i + 1] ?? ''))
    if (!m && min && min >= 10 && HOURS.has(x) && !UNITS.test(w[i + 2] ?? '')) { m = min; to++; strong = true } else if (!m && tail) { m = tail[1]; to++; strong = true }
    if (UNITS.test(w[to + 1] ?? '')) { i = to + 1; continue }
    const o = OCLOCK.has(w[to + 1]) || /^[ap]m$/.test(w[to + 1] ?? '')
    if (o) to++
    const cue = strong || o || (!SHY.has(x) && (LEADS.has(w[i - 1]) || TRAILS.has(w[to + 1])))
    const few = w.filter((y, k) => (k < i || k > to) && !stop(k) && y !== ',' && !FILLER.has(y) && !NOT_AFTER.has(y) && !number(k)).length <= 2
    if (cue || (few && !SHY.has(x))) found.push({ h: n.n, m, from: i, to, strong: cue })
    i = to
  }
  const refused = (f: Found) => {
    let k = f.to + 1; while (SKIP.has(w[k]) || (w[k] === ',' && NOT_AFTER.has(w[k + 1]))) k++
    if (!stop(k) && NOT_AFTER.has(w[k]) && !/^(later|after|before|more)$/.test(w[k + 1] ?? '')) return true
    k = f.from - 1; while (SKIP.has(w[k])) k--
    return !stop(k) && NOT_BEFORE.has(w[k])
  }
  const part2 = AM.test(text) || w.some((x, i) => x === 'am' && (/^\d/.test(w[i - 1] ?? '') || HOURS.has(w[i - 1]) || EN_MIN[w[i - 1]])) ? // "I am stuck" is not a morning
    'am' : PM.test(text) ? 'pm' : null
  const kept = found.filter(f => !refused(f)).map(f => settle(f.h * 60 + f.m, f.h, part2, near, now))
  const all = [...new Set(kept)], fresh = all.filter(t => t !== near), use = fresh.length ? fresh : all
  return use.length ? { at: use[0], sure: use.length === 1 } : null
}
const at = (h: number, d: number, from: number, to: number): Found => { const t = (h * 60 + d + 1440) % 1440; return { h: Math.floor(t / 60) || 12, m: t % 60, from, to, strong: true } }
function settle(t: number, h: number, half: 'am' | 'pm' | null, near: number, now: number) {
  if (h > 12) return t % 1440
  const am = t % 720, pm = am + 720
  if (half) return half === 'am' ? am : pm
  const open = [am, pm].filter(x => x > now), from = open.length ? open : [am, pm]
  return from.sort((a, b) => Math.abs(a - near) - Math.abs(b - near))[0]
}
/** "in half an hour", "30 minutes late", "aadhe ghante baad". Only with a word that makes it a moment and not a length. */
function relative(s: string, near: number, now: number): number | null {
  const m = s.match(part('(half an hour|half hour|an hour|one hour|aadhe ghante|aadha ghanta|ek ghante|आधे घंटे|एक घंटे|(\\d{1,2})\\s*(?:minutes?|mins?|minat|मिनट))'))
  if (!m) return null
  const rest = s.slice(m.index! + m[0].length), lead = s.slice(0, m.index!), d = m[2] ? Number(m[2]) : /half|aadh|आधे/.test(m[1]) || m[1].startsWith(plain('आधे')) ? 30 : 60
  const late = part('^\\s*(?:later|late|baad|बाद)').test(rest), soon = /(?:^|\s)in\s+(?:about\s+|like\s+)?$/.test(lead) || part('^\\s*(?:mein|me|में|from now)(?:\\s|$)').test(rest)
  if (!late && !soon) return null
  const t = late ? near + d : Math.ceil((now + d) / 5) * 5
  return t < 1440 ? t : null
}
