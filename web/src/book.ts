// Small helpers the workout screens share, and what those screens need to know about someone's past.
import { createContext } from 'react'
import type { Lift, Look, SetRow } from '../../shared/api.ts'
export type { Lift, SetRow }

export type Log = Record<string, { when: string; sets: SetRow[] }>
/** What someone logged before, what to aim for next, and the sets a lift starts with. */
export type Book = { log: Log; target: (name: string) => number[]; start: (name: string) => { kg: number | ''; reps: number | '' }[] }
export const BookOf = createContext<Book>({ log: {}, target: () => [], start: () => [] })
export type Post = { id: string; who: string; look?: Look | null; when: string; title: string; note?: string; lifts: Lift[]; mins: number; comments: { who: string; text: string }[]; likes: string[] }

export const nSets = (lifts: Lift[]) => lifts.reduce((a, l) => a + l.sets.length, 0)
export const show = (x: SetRow) => (x.kg ? `${x.kg} × ${x.reps}` : `${x.reps}`)
export const line = (sets: SetRow[]) => sets.some(x => x.kg !== sets[0].kg) ? sets.map(show).join(', ') : (sets[0].kg ? `${sets[0].kg} × ` : '') + sets.map(x => x.reps).join(', ')
export const clock = (secs: number) => { const s = Math.round(secs), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}` }
