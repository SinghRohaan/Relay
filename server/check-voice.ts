// Does the voice work with your key? Run once after putting SARVAM_API_KEY in .env:
//   node --no-warnings server/check-voice.ts
// Speaks one short line, listens to it, and asks the model what it meant. Costs a few paise.
import { hear, MODELS, PRICE, SarvamError, speak, understand } from './sarvam.ts'
import { clock, hhmm, mins, parseTime } from './times.ts'
try { process.loadEnvFile('.env') } catch { /* no .env is fine if the key is set another way */ }

const LINE = '7:30 works for me. I am stuck till then.'
const WHY: Record<SarvamError['kind'], string> = {
  key: 'Sarvam did not accept the key. Copy it again from the Sarvam dashboard into .env, as SARVAM_API_KEY=your-key, with no quotes or spaces.',
  credits: 'The key works, but the account has no credits left.', busy: 'Sarvam is busy or you are over your request limit. Wait a minute and run this again.',
  slow: 'Sarvam took too long to answer. Try again.', offline: 'Could not reach Sarvam. Check your internet connection.', bad: 'Sarvam refused the request or sent back something unexpected. The API may have changed since this was written.',
}
let cost = 0, step = ''
const timed = async <T>(name: string, f: () => Promise<T>) => { step = name; const t = performance.now(), x = await f(); return { x, took: `${((performance.now() - t) / 1000).toFixed(1)} s` } }

async function check() {
  if (!process.env.SARVAM_API_KEY) { console.log('There is no key yet. Add it to the file .env in this folder, as SARVAM_API_KEY=your-key, then run this again.'); return 1 }
  console.log('Checking Relay\'s voice with Sarvam.\n')
  const said = await timed(`Speaking (${MODELS.speak})`, () => speak(LINE, 'en-IN').audio); cost += LINE.length / 1000 * PRICE.chars
  const seconds = Math.max(0, (said.x.length - 44) / 48000); console.log(`1. Speaking works. ${said.took} for ${seconds.toFixed(1)} seconds of sound.`)
  const wav = slower(said.x), heard = await timed(`Listening (${MODELS.hear})`, () => hear(wav, ['Relay'])); cost += (wav.length - 44) / 32000 / 60 * PRICE.minute
  if (!heard.x.text) { console.log('2. Listening answered, but heard nothing in the recording.'); return 1 }
  console.log(`2. Listening works. ${heard.took}. It heard: "${heard.x.text}"`)
  const meant = await timed(`Understanding (${MODELS.think})`, () => understand(heard.x.text, { question: 'A friend is training at 7:00 this evening. Are you coming?', time: '19:00', now: '17:00' })); cost += 800 / 1e6 * PRICE.read + 60 / 1e6 * PRICE.write
  const t = parseTime(heard.x.text, mins('19:00'), mins('17:00')), time = t ? hhmm(t.at) : meant.x.time
  console.log(`3. Understanding works. ${meant.took}. It took that as: ${meant.x.intent}${meant.x.time ? ', ' + clock(meant.x.time) : ''}.`)
  if (time !== '19:30') { console.log('\nAll three services answered, but the time came out wrong, so listen carefully when you try a real call.'); return 1 }
  return 0
}
/** Relay speaks at 24,000 samples a second and listens at 16,000, so this reads between the samples. */
function slower(wav: Uint8Array): Uint8Array {
  const from = Buffer.from(wav), at = from.indexOf('data') + 8, rate = from.readUInt32LE(24), n = Math.floor((from.length - at) / 2 * 16000 / rate), to = Buffer.alloc(44 + n * 2)
  from.copy(to, 0, 0, 36); to.writeUInt32LE(16, 16); to.write('data', 36); to.writeUInt32LE(36 + n * 2, 4); to.writeUInt32LE(16000, 24); to.writeUInt32LE(32000, 28); to.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) { const x = i * rate / 16000, k = Math.floor(x), read = (j: number) => at + j * 2 + 1 < from.length ? from.readInt16LE(at + j * 2) : 0; to.writeInt16LE(Math.round(read(k) + (read(k + 1) - read(k)) * (x - k)), 44 + i * 2) }
  return new Uint8Array(to)
}
let code = 1
try { code = await check() } catch (e) { console.log(`\n${step} did not work. ${e instanceof SarvamError ? WHY[e.kind] + (e.status ? ` (${e.status}${e.code ? ', ' + e.code : ''})` : '') : 'Something unexpected went wrong.'}`) }
if (cost) console.log(`\nThis cost roughly ${cost.toFixed(2)} rupees.${code ? '' : ' Voice is ready.'}`)
process.exitCode = code
