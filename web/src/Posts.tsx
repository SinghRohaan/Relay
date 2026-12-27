import { useRef, useState, type FormEvent } from 'react'
import { best } from '../../shared/plan.ts'
import { line, nSets, show, type Post } from './book.ts'
import { Avatar, Icon, toneOf } from './ui.tsx'

/** A workout someone shared. `me` is how you appear in the likes. The comment you type stays put until it was saved. */
export function PostCard({ post, me, onLike, onComment, onHistory }: { post: Post; me: string; onLike: (on: boolean) => void; onComment: (text: string, on?: string) => Promise<boolean>; onHistory: (name: string) => void }) {
  const [page, setPage] = useState(0), [draft, setDraft] = useState(''), [on, setOn] = useState<string>(), [open, setOpen] = useState(-1), [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), go = (n: number) => box.current?.scrollTo({ left: n * box.current.clientWidth, behavior: 'smooth' })
  const liked = post.likes.includes(me), first = post.lifts[0], top = best(first.sets), sets = nSets(post.lifts)
  const say = async (e: FormEvent) => { e.preventDefault(); if (!draft.trim() || busy) return; setBusy(true); if (await onComment(draft.trim(), on)) { setDraft(''); setOn(undefined) } setBusy(false) }
  return <article className="post">
    <header><Avatar who={post.who} look={post.look} /><div className="t"><strong>{post.who}</strong><small>{post.when}</small></div></header>
    <h3>{post.title}</h3>
    {post.note && <p className="sub" style={{ margin: '-4px 0 12px', fontSize: 15 }}>{post.note}</p>}
    <div className="pages" ref={box} onScroll={e => setPage(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
      <div className="page"><div className="shots"><div className={'shot ' + toneOf(post.who)}><small>{first.name}</small><span><b>{top.kg ? `${top.kg} kg × ${top.reps}` : `${top.reps} reps`}</b><small className="num">{post.mins} min, {sets} {sets === 1 ? 'set' : 'sets'}</small></span></div></div></div>
      <div className="page" tabIndex={0} aria-label="Exercises" style={{ height: 240, overflowY: 'auto' }}><ul className="lifts">{post.lifts.map((l, i) => <li key={i}><button className="row" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}><span className="t"><strong>{l.name}</strong></span><span className="r">{show(best(l.sets))}<small>{l.sets.length} {l.sets.length === 1 ? 'set' : 'sets'}</small></span></button>
        {open === i && <div className="open"><span className="num">{line(l.sets)}</span><span><button className="text" onClick={() => { setOn(l.name); input.current?.focus() }}>Comment</button><button className="text" style={{ marginLeft: 14 }} onClick={() => onHistory(l.name)}>My history</button></span></div>}</li>)}</ul></div>
    </div>
    <div className="dots" role="tablist" aria-label="Best set or exercises">{['Best set', 'Exercises'].map((t, i) => <button role="tab" key={t} aria-label={t} aria-selected={page === i} onClick={() => go(i)}><i /></button>)}</div>
    <div className="acts">
      <button aria-pressed={liked} aria-label={`Like, ${post.likes.length}`} onClick={() => onLike(!liked)}><Icon n="heart" />{post.likes.length}</button>
      <button aria-label={`Comment, ${post.comments.length}`} onClick={() => input.current?.focus()}><Icon n="chat" />{post.comments.length}</button><span className="grow" />
      <button onClick={() => go(page ? 0 : 1)}>{page ? 'Back' : 'See exercises'}</button></div>
    <ul className="comments">{post.comments.map((c, i) => <li key={i}><b>{c.who}</b> {c.text}</li>)}</ul>
    <form className="say" onSubmit={say}><input ref={input} value={draft} maxLength={240} onChange={e => setDraft(e.target.value)} aria-label="Write a comment" placeholder={on ? `On ${on}` : 'Add a comment'} /><button aria-label="Post comment" disabled={busy}><Icon n="up" s="sm" /></button></form>
  </article>
}
