import '@fontsource-variable/funnel-display/index.css'
import '@fontsource-variable/funnel-sans/index.css'
import '@fontsource-variable/anek-tamil/index.css'
import './style.css'
import { PixelPerson, type PixelMove } from '../../shared/pixel.ts'
import { clock, hhmm, mins, parseTime } from '../../server/times.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const START = mins('19:00'), NOW = mins('17:00')
const TRIES: [string, string][] = [['saade saat baje', 'hi'], ['quarter past seven', 'en'], ['ஏழரை மணிக்கு', 'ta'], ['सवा सात बजे', 'hi'], ['ఏడున్నరకి', 'te'], ['সাড়ে সাতটায়', 'bn'], ['8 ke baad', 'hi'], ['7 nahi, 7:30', 'hi']]
const TRICKS: PixelMove[] = ['flex', 'dance', 'curl', 'hop', 'squat', 'stretch']

const person = new PixelPerson($<HTMLCanvasElement>('canvas'), innerWidth < 900 ? 200 : 330, matchMedia('(prefers-reduced-motion: reduce)').matches)
person.start()
let back = 0, trick = 0
/** Do something for a moment, then stand again. */
function act(move: PixelMove, seconds: number) { person.move = move; clearTimeout(back); back = window.setTimeout(() => { person.move = 'idle' }, seconds * 1000) }
act('wave', 2.5)

const box = $<HTMLInputElement>('said')
let wait = 0
function read() {
  const said = box.value.trim(), t = said ? parseTime(said, START, NOW) : null
  $('answer').textContent = t ? clock(hhmm(t.at)) : ''
  $('why').textContent = !said ? '' : !t ? "Relay didn't hear a time there, so it would ask again." : t.sure ? 'Relay says it back to you before anything is agreed.' : 'Relay heard more than one time, so it would check.'
  clearTimeout(wait); wait = window.setTimeout(() => {
    $('bubble').textContent = !said ? 'What time are you training?' : !t ? 'What time was that?' : t.at === START ? '7:00. See you there.' : `${clock(hhmm(t.at))}. Is that right?`
    if (said) act(t ? 'talk' : 'look', 2)
  }, 350)
}
box.addEventListener('input', read)
for (const [words, lang] of TRIES) {
  const b = document.createElement('button'); b.type = 'button'; b.textContent = words; b.lang = lang
  b.onclick = () => { box.value = words; read() }
  $('tries').append(b)
}
$('person').onclick = () => act(TRICKS[trick++ % TRICKS.length], 3)
addEventListener('pointermove', e => { const r = $('person').getBoundingClientRect(), at = (v: number, size: number) => Math.max(-1, Math.min(1, v / size)); person.eye = [at(e.clientX - r.x - r.width / 2, 300), at(e.clientY - r.y - r.height / 3, 300)] })
