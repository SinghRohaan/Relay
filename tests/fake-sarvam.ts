// A local stand-in for Sarvam. It refuses requests that don't match the documented shapes and answers with the documented ones.
// It can't hear: tests tell it what the next recording "says". Used by the unit tests and, run on its own, by tests/voice-e2e.mjs.
//   node --no-warnings tests/fake-sarvam.ts 5249
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

export type Label = { intent: string; time: string; language: string; acknowledgement: string; english: string; dodging: number; danger: number; none: number }
type Line = { text: string; lang: string; sure?: number; label?: Partial<Label> | string }
type Fault = { path: string; status?: number; code?: string; wait?: number; raw?: string; retryAfter?: string }
/** What Dictate and Document AI answer with next. */
type Note = { transcript: string; text?: string; output?: unknown }
export type Seen = { path: string; key: string; fields: Record<string, unknown>; seconds?: number }
const LANGS = ['hi-IN', 'bn-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN', 'en-IN', 'gu-IN'], MORE = ['as-IN', 'ur-IN', 'ne-IN', 'kok-IN', 'ks-IN', 'sd-IN', 'sa-IN', 'sat-IN', 'mni-IN', 'brx-IN', 'mai-IN', 'doi-IN', 'unknown']
const SPEAKERS = ['shubh_enhi_ads', 'aparna_en_companion', 'aparna_hi_customer', 'nila_ta_customer', 'kavitha_te_conversation', 'sahana_kn_customer', 'anagha_ml_companion', 'ishita_mr_conversational', 'roopa_bn_conversational', 'pooja_gu_conversational', 'anand_pa_conversation']
export const KEY = 'stand-in-key'

/** 16-bit mono WAV of `seconds` of a soft, uneven tone, so it reads as sound and not as silence. */
export function tone(seconds: number, rate = 16000, hz = 180): Buffer {
  const n = Math.round(seconds * rate), b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) { const t = i / rate, swell = 0.5 + 0.5 * Math.sin(t * 22), fade = Math.min(1, t * 20, (seconds - t) * 20); b.writeInt16LE(Math.round(5000 * swell * fade * (Math.sin(6.2832 * hz * t) + 0.4 * Math.sin(6.2832 * hz * 2.1 * t))), 44 + i * 2) }
  return b
}

export async function fakeSarvam(port = 0) {
  let seconds = 0; const says: Line[] = [], labels = new Map<string, Line['label']>(), words = new Map<string, string>(), faults: Fault[] = [], notes: Note[] = [], plans: { result: unknown; annotations?: unknown; status?: string }[] = [], jobs = new Map<string, { asked: number; plan: { result: unknown; annotations?: unknown; status?: string } }>(), seen: Seen[] = []
  const no = (res: ServerResponse, status: number, code: string, message: string) => send(res, status, { error: { request_id: 'fake', message, code } })
  const send = (res: ServerResponse, status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
  const only = (o: Record<string, unknown>, keys: string) => Object.keys(o).find(k => !keys.split(' ').includes(k))

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const parts: Buffer[] = []; for await (const p of req) parts.push(p as Buffer)
    const raw = Buffer.concat(parts), path = (req.url ?? '').split('?')[0], type = req.headers['content-type'] ?? '', json = () => { try { return JSON.parse(raw.toString()) as Record<string, unknown> } catch { return null } }
    if (path === '/_say') { api.say(...(json() as unknown as Line[])); return send(res, 200, {}) }
    if (path === '/_means') { const m = json() as unknown as { said: string; there: string }; words.set(m.said, m.there); return send(res, 200, {}) }
    if (path === '/_length') { seconds = Number(json()?.seconds); return send(res, 200, {}) } // how long every spoken line lasts from now on, 0 for the usual
    if (path === '/_fault') { faults.push(json() as unknown as Fault); return send(res, 200, {}) }
    if (path === '/_note') { notes.push(json() as unknown as Note); return send(res, 200, {}) }
    if (path === '/_plan') { plans.push(json() as unknown as { result: unknown }); return send(res, 200, {}) }
    if (path === '/_seen') return send(res, 200, seen)
    const key = String(req.headers['api-subscription-key'] ?? '')
    if (key !== KEY) return no(res, 403, 'invalid_api_key_error', 'Invalid API key')
    const job = /^\/doc-ai\/v1\/job\/([\w-]+)\/(status|results)$/.exec(path)
    if (req.method !== 'POST' && !(req.method === 'GET' && job)) return no(res, 404, 'not_found_error', 'Not found')
    const fault = faults.findIndex(f => f.path === path)
    if (fault >= 0) {
      const [f] = faults.splice(fault, 1); seen.push({ path, key, fields: { fault: f.status ?? 'odd' } })
      if (f.wait) await new Promise(ok => setTimeout(ok, f.wait))
      if (f.raw !== undefined) { res.writeHead(f.status ?? 200, { 'content-type': 'application/json' }); return res.end(f.raw) }
      if (f.status) { if (f.retryAfter) res.setHeader('retry-after', f.retryAfter); return no(res, f.status, f.code ?? 'internal_server_error', 'Broken on purpose') }
    }

    if (job) {
      const j = jobs.get(job[1]); if (!j) return no(res, 404, 'not_found_error', 'No such job')
      const status = ++j.asked < 2 ? 'running' : j.plan.status ?? 'completed'; seen.push({ path, key, fields: {} })
      if (job[2] === 'status') return send(res, 200, { job_id: job[1], status, pipeline: 'extract', usage: { pages_total: 1 }, documents: [] })
      return j.asked < 2 ? no(res, 409, 'RESULTS_NOT_READY', 'Not ready') : send(res, 200, { type: 'extract', job_id: job[1], status, version: 1, usage: { pages_total: 1 }, result: j.plan.result, annotations: j.plan.annotations ?? {} })
    }
    if (path === '/doc-ai/v1/job/extract' || path === '/v2/dictate') {
      if (!type.startsWith('multipart/form-data')) return no(res, 400, 'invalid_request_error', 'multipart/form-data expected')
      const form = await new Response(raw, { headers: { 'content-type': type } }).formData(), fields = Object.fromEntries([...form].filter(([, v]) => typeof v === 'string')) as Record<string, string>, file = form.get('file'), dictate = path === '/v2/dictate'
      const extra = only(Object.fromEntries(form), dictate ? 'file language_code mode style vocabulary context output_rules model' : 'file upload_ids schema config_id language output_format classification model mode instructions auto_orient')
      if (extra) return no(res, 400, 'invalid_request_error', `Unknown field ${extra}`)
      if (!(file instanceof File) || !file.size) return no(res, 400, 'invalid_request_error', 'file is required')
      if (dictate) {
        const w = Buffer.from(await file.arrayBuffer()), v = JSON.parse(fields.vocabulary ?? '[]') as { word?: string }[]
        if (w.toString('latin1', 0, 4) !== 'RIFF' || (w.length - 44) / 32000 > 30) return no(res, 400, 'invalid_request_error', 'Audio could not be read')
        if (!['codemix', 'transcribe', 'translit', 'verbatim'].includes(fields.mode) || !Array.isArray(v) || v.length > 1000 || !v.every(x => typeof x.word === 'string' && x.word)) return no(res, 400, 'invalid_request_error', 'mode or vocabulary')
        const n = notes.shift(), t = n?.transcript ?? ''; seen.push({ path, key, fields, seconds: (w.length - 44) / 32000 })
        return send(res, 200, { request_id: 'fake', model: 'dictate-v1', transcript: t, text: n?.text ?? t, language_code: 'en-IN', corrections: [], degraded: null, usage: {}, output: { text: typeof n?.output === 'string' ? n.output : JSON.stringify(n?.output ?? { sets: [] }), degraded: null, usage: {} } })
      }
      const root = JSON.parse(fields.schema) as { type?: string; properties?: object }; if (root.type !== 'object' || !root.properties || (fields.instructions?.length ?? 0) > 8000) return no(res, 400, 'invalid_request_error', 'schema')
      const id = `job-${jobs.size + 1}-stand-in`; jobs.set(id, { asked: 0, plan: plans.shift() ?? { result: { title: '', exercises: [] } } }); seen.push({ path, key, fields: { ...fields, type: file.type, size: file.size } })
      return send(res, 201, { job_id: id, status: 'pending', run_id: 'run' })
    }
    if (path === '/speech-to-text') {
      if (!type.startsWith('multipart/form-data')) return no(res, 400, 'invalid_request_error', 'multipart/form-data expected')
      const form = await new Response(raw, { headers: { 'content-type': type } }).formData(), fields = Object.fromEntries([...form].filter(([, v]) => typeof v === 'string')), file = form.get('file')
      const extra = only(Object.fromEntries(form), 'file model mode language_code timestamp_granularity input_audio_codec keyterms')
      if (extra) return no(res, 400, 'invalid_request_error', `Unknown field ${extra}`)
      if (!(file instanceof File)) return no(res, 400, 'invalid_request_error', 'file is required')
      if (!['saaras:v4', 'saaras:v3'].includes(String(fields.model))) return no(res, 400, 'invalid_request_error', 'model')
      if (!['transcribe', 'translate', 'verbatim', 'translit', 'codemix'].includes(String(fields.mode))) return no(res, 400, 'invalid_request_error', 'mode')
      if (![...LANGS, ...MORE].includes(String(fields.language_code))) return no(res, 400, 'invalid_request_error', 'language_code')
      if (fields.keyterms) { let k: unknown; try { k = JSON.parse(String(fields.keyterms)) } catch { k = null } if (!Array.isArray(k) || k.length > 50 || !k.every(x => typeof x === 'string' && x.length <= 64)) return no(res, 400, 'invalid_request_error', 'keyterms') }
      const w = Buffer.from(await file.arrayBuffer())
      if (!/^audio\/(x-)?wav/.test(file.type) || w.toString('latin1', 0, 4) !== 'RIFF' || w.readUInt32LE(4) !== w.length - 8 || w.readUInt16LE(22) !== 1 || w.readUInt32LE(24) !== 16000 || w.readUInt32LE(40) !== w.length - 44) return no(res, 400, 'invalid_request_error', 'Audio could not be read')
      const seconds = (w.length - 44) / 32000; if (seconds > 30) return no(res, 400, 'invalid_request_error', 'Audio is longer than 30 seconds')
      let loud = 0; for (let i = 44; i + 1 < w.length; i += 2) loud = Math.max(loud, Math.abs(w.readInt16LE(i)))
      seen.push({ path, key, fields: { ...fields, loud }, seconds })
      const s = loud < 300 ? undefined : says.shift()
      return send(res, 200, { request_id: 'fake', transcript: s?.text ?? '', language_code: s?.lang ?? null, language_probability: s ? s.sure ?? 0.98 : null })
    }

    const b = json(); if (!type.startsWith('application/json') || !b) return no(res, 400, 'invalid_request_error', 'JSON expected')
    if (path === '/text-to-speech') {
      const extra = only(b, 'text language_code speaker model pace pitch loudness temperature speech_sample_rate output_audio_codec enable_preprocessing dict_id enable_cached_responses')
      if (extra) return no(res, 422, 'unprocessable_entity_error', `Unknown field ${extra}`)
      if (typeof b.text !== 'string' || !b.text || b.text.length > 2500) return no(res, 400, 'invalid_request_error', 'text')
      if (!LANGS.includes(String(b.language_code))) return no(res, 400, 'invalid_request_error', 'language_code')
      if (b.model !== 'bulbul:v4-flash' && b.model !== 'bulbul:v3') return no(res, 400, 'invalid_request_error', 'model')
      if (b.speaker !== undefined && !SPEAKERS.includes(String(b.speaker))) return no(res, 400, 'invalid_request_error', 'speaker does not match the model')
      if (![8000, 16000, 22050, 24000, 32000, 44100, 48000].includes(Number(b.speech_sample_rate))) return no(res, 400, 'invalid_request_error', 'speech_sample_rate')
      if (b.output_audio_codec !== 'wav') return no(res, 400, 'invalid_request_error', 'the stand-in only makes wav')
      seen.push({ path, key, fields: b }); return send(res, 200, { request_id: 'fake', audios: [tone(seconds || Math.min(2.5, 0.4 + b.text.length * 0.02), Number(b.speech_sample_rate)).toString('base64')] })
    }
    if (path === '/v2/chat/completions') {
      const extra = only(b, 'messages model temperature top_p reasoning_effort max_tokens stream stop n seed response_format')
      if (extra) return no(res, 400, 'invalid_request_error', `Unknown field ${extra}`)
      if (!['sarvam-105b', 'sarvam-105b-conversations', 'gemma4'].includes(String(b.model))) return no(res, 404, 'not_found_error', 'model')
      const ms = b.messages as { role: string; content: string }[] | undefined, rf = b.response_format as { type?: string; json_schema?: { name?: string; strict?: boolean; schema?: { properties: Record<string, { type: string; enum?: string[] }>; required: string[] } } } | undefined
      if (!Array.isArray(ms) || !ms.length || !ms.every(m => ['system', 'user', 'assistant'].includes(m.role) && typeof m.content === 'string')) return no(res, 400, 'invalid_request_error', 'messages')
      if (!(b.reasoning_effort === null || ['low', 'medium', 'high'].includes(String(b.reasoning_effort)))) return no(res, 400, 'invalid_request_error', 'reasoning_effort')
      const sc = rf?.json_schema?.schema; if (rf?.type !== 'json_schema' || !/^[\w-]+$/.test(rf.json_schema?.name ?? '') || !sc?.properties) return no(res, 400, 'invalid_request_error', 'response_format')
      seen.push({ path, key, fields: b })
      const said = String((JSON.parse(ms.at(-1)!.content) as { reply?: string }).reply), l = labels.get(said)
      const content = typeof l === 'string' ? l : JSON.stringify({ intent: 'unclear', time: '', language: 'en-IN', acknowledgement: '', english: '', ...(({ dodging: _, danger: __, none: ___, ...rest }) => rest)((l ?? {}) as Partial<Label>) })
      return send(res, 200, { id: 'fake', object: 'chat.completion', created: 1, model: b.model, choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content, refusal: null, reasoning_content: null } }], usage: { prompt_tokens: Math.ceil(raw.length / 4), completion_tokens: 40, total_tokens: Math.ceil(raw.length / 4) + 40 } })
    }
    if (path === '/v2/systemone') {
      const extra = only(b, 'model state questions'), qs = b.questions as Record<string, { type?: string; instructions?: string; criteria?: unknown }> | undefined
      if (extra) return no(res, 422, 'unprocessable_entity_error', `Unknown field ${extra}`)
      if (b.model !== 'sarvam-prism') return no(res, 404, 'not_found_error', 'model')
      if (typeof b.state !== 'string' || !b.state || !qs || !Object.keys(qs).length || !Object.values(qs).every(q => q.type === 'noul' && typeof q.instructions === 'string' && q.instructions)) return no(res, 400, 'invalid_request_error', 'questions')
      seen.push({ path, key, fields: b })
      const l = labels.get(String((JSON.parse(b.state) as { reply?: string }).reply)), p: Record<string, unknown> = { dodging: 0.04, danger: 0.02, none: 0.03, ...(typeof l === 'object' ? l : {}) }
      return send(res, 200, { model: b.model, answers: Object.fromEntries(Object.keys(qs).map(k => [k, { type: 'noul', noul: p[k] ?? 0.5 }])), usage: { input_tokens: Math.ceil(raw.length / 4), output_tokens: 0 } })
    }
    if (path === '/translate') {
      const extra = only(b, 'input source_language_code target_language_code speaker_gender mode model output_script numerals_format')
      if (extra) return no(res, 422, 'unprocessable_entity_error', `Unknown field ${extra}`)
      if (b.model !== 'mayura:v1' || !['formal', 'modern-colloquial', 'classic-colloquial', 'code-mixed'].includes(String(b.mode))) return no(res, 400, 'invalid_request_error', 'model')
      if (typeof b.input !== 'string' || !b.input || b.input.length > 1000) return no(res, 400, 'invalid_request_error', 'input')
      if (![...LANGS, 'auto'].includes(String(b.source_language_code)) || !LANGS.includes(String(b.target_language_code)) || b.source_language_code === b.target_language_code) return no(res, 400, 'invalid_request_error', 'language')
      seen.push({ path, key, fields: b }); return send(res, 200, { request_id: 'fake', translated_text: words.get(b.input) ?? `(${b.target_language_code}) ${b.input}`, source_language_code: b.source_language_code === 'auto' ? 'hi-IN' : b.source_language_code })
    }
    return no(res, 404, 'not_found_error', 'Not found')
  }
  const server = createServer((q, s) => { handle(q, s).catch(e => no(s, 500, 'internal_server_error', String(e))) })
  await new Promise<void>(ok => server.listen(port, '127.0.0.1', ok))
  const api = {
    base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, faults,
    /** What the next recordings will turn out to say, and how the model labels each. */
    say: (...l: Line[]) => { for (const x of l) { says.push(x); if (x.label !== undefined) labels.set(x.text, x.label) } },
    label: (text: string, l: Line['label']) => { labels.set(text, l) },
    /** What a sentence becomes when it is translated. */
    means: (text: string, there: string) => { words.set(text, there) },
    /** What the next clip says when it is dictated, with the sets the model writes down. */
    note: (...n: Note[]) => { notes.push(...n) },
    /** What the next photo of a plan turns out to be. */
    plan: (...p: typeof plans) => { plans.push(...p) },
    close: () => { server.closeAllConnections(); return new Promise(ok => server.close(ok)) },
  }
  return api
}
if (process.argv[1]?.replaceAll('\\', '/').endsWith('tests/fake-sarvam.ts')) { const f = await fakeSarvam(Number(process.argv[2] ?? 5249)); console.log('Stand-in on ' + f.base) }
