import { useEffect, useState } from 'react'
import { api } from './api.ts'
import { Icon, Sheet } from './ui.tsx'
import './pixel.css'

/** Shown for /?link=CODE: "Connect this laptop?" */
export function LinkLaptop({ code, onClose }: { code: string; onClose: () => void }) {
  const tidy = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), path = '/links/' + tidy
  const [label, setLabel] = useState<string | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState<'no' | 'yes' | 'late' | 'done'>('no')
  useEffect(() => { if (tidy.length < 8) setErr('This link is not complete. Start again from the laptop.'); else api<{ label: string }>(path).then(r => setLabel(r.label), e => setErr((e as Error).message)) }, [])
  const yes = async () => { setBusy(true); setErr(''); try { await api(path, {}); setSaid('yes') } catch (e) { setErr((e as Error).message); setLabel(null) } setBusy(false) }
  // It only counts once the laptop has picked up its own key, which takes a second or two.
  useEffect(() => { if (said !== 'yes') return; let n = 0; const t = setInterval(async () => { const r = await api<{ taken: boolean }>(path + '/taken').catch(() => null); if (r?.taken) setSaid('done'); else if (++n >= 12) setSaid('late') }, 1500); return () => clearInterval(t) }, [said])
  if (said === 'yes') return <Sheet title="Waiting for your laptop" sub="This takes a few seconds." onClose={onClose}><p className="sub" role="status">Connecting</p></Sheet>
  if (said === 'late') return <Sheet title="Your laptop hasn't answered" sub="Open Relay on it. If the code is gone from its screen, right-click your pixel person and choose Connect to start again." onClose={onClose}><div className="link-acts"><button className="btn soft" onClick={onClose}>Close</button><button className="btn" onClick={() => setSaid('yes')}>Check again</button></div></Sheet>
  if (said === 'done') return <Sheet title="Laptop connected" sub="Your pixel person appears on it in a few seconds. You can remove this laptop any time in the You tab." onClose={onClose}><button className="cta" style={{ marginTop: 16 }} onClick={onClose}>Done</button></Sheet>
  return <Sheet title="Connect this laptop?" sub={label !== null ? 'It will show your pixel person, your plan for today, and who trained.' : undefined} onClose={onClose}>
    {label !== null && <>
      <div className="link-code"><small>{label}</small><strong className="num">{tidy.slice(0, 4)}-{tidy.slice(4)}</strong></div>
      <p className="note sun"><Icon n="shield" />Say yes only if this same code is on your own laptop's screen right now.</p>
      <div className="link-acts"><button className="btn soft" onClick={onClose}>Not mine</button><button className="btn" onClick={yes} disabled={busy}>{busy ? 'Connecting' : 'Codes match, connect'}</button></div></>}
    {err && <><p className="note sun" role="alert"><Icon n="laptop" />{err}</p><button className="cta" style={{ marginTop: 16 }} onClick={onClose}>Close</button></>}
    {label === null && !err && <p className="sub" role="status">Checking the code</p>}
  </Sheet>
}
