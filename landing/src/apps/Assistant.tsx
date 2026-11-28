// Role assistant: answers from the live stream in plain language. Ask in your own words (rephrasing, typos and Hinglish
// are understood by the backend intent engine, or by Claude when configured), or tap a loaded question. Every answer
// shows what it understood, how sure it is, a deep link to the right app, and follow-up questions.
import { ArrowUpRight, Bot, Mic, RotateCcw, Send, Sparkles, Volume2, VolumeX, X } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { post } from './api'
import { canListen, listen, say } from './speech'

type Msg = { role: 'user' | 'assistant'; text: string; meta?: string; intent?: string; confidence?: number; followups?: string[]; link?: string | null }

const GROUPS: Record<string, [string, string[]][]> = {
  supervisor: [['Right now', ['What should I fix first?', 'How many deliveries are late?', 'Which vans should be pulled from service?']],
    ['City and yard', ['Is there flooding right now?', 'Which bay is free next?']], ['Trust', ['Is Condense live?', 'Is the data tamper-proof?']]],
  dispatcher: [['Triage', ['Which delivery is most at risk?', 'Why is DL-17 late?', 'What should I do about DL-17?']],
    ['Plan', ['What if we acted 3 minutes earlier on TR-09?', 'Which EVs are free right now?', 'Which bay is free next?']], ['Understand', ['How is the risk score computed?', 'Why are deliveries late overall?']]],
  driver: [['My run', ['What is my next stop?', 'Any hazards on my route?', 'How much battery do I have?']], ['Conditions', ['What is the weather now?', 'Is there flooding right now?']]],
  customer: [['My parcel', ['When will my parcel arrive?', 'Can I change the delivery time?']]],
  fleet: [['Health', ['Which vans should be pulled from service?', 'Is V-03 safe to drive?', 'Is EV-07 overheating?']], ['Energy', ['Which EVs arrive below reserve?']]],
  energy: [['Charge', ['Which EVs arrive below reserve?', 'Which EVs are free right now?', 'Are the chargers working?']], ['Vehicles', ['How much battery does EV-07 have?']]],
  safety: [['Driving', ['Who had the most harsh braking?', 'Is the risk score fair to drivers?']], ['Context', ['Is there flooding right now?']]],
  city: [['City', ['Is there flooding right now?', 'What is the air quality?', 'What is the weather now?']]],
  yard: [['Bays', ['Which bay is free next?', 'Which hub is worst?', 'How many deliveries are late?']]],
  insights: [['Performance', ['How many deliveries are late?', 'Why are deliveries late overall?', 'Which hub is worst?']], ['Automation', ['What did automation do?']]],
  pipeline: [['Stream', ['Is Condense live?', 'How many records were rejected?', 'Is the data tamper-proof?']], ['Partners', ['What did partners receive?']]],
}
const NAME: Record<string, string> = { supervisor: 'Command', dispatcher: 'Dispatch', driver: 'Driver', customer: 'Customer', fleet: 'Fleet', energy: 'Energy', safety: 'Safety', city: 'City', yard: 'Yard', insights: 'Insights', pipeline: 'Pipeline' }
const APP: Record<string, string> = { '/ops': 'Dispatch', '/fleet': 'Fleet', '/energy': 'Energy', '/city': 'City', '/yard': 'Yard', '/safety': 'Safety', '/insights': 'Insights', '/flow': 'Pipeline canvas', '/quality': 'Data quality', '/notary': 'Notary', '/command': 'Command', '/driver': 'Driver', '/track': 'Customer', '/theatre': 'Theatre', '/': 'Risk lab' }

/** Minimal, safe rendering: **bold**, `code`, _italic_, bullets and quotes. No HTML injection. */
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_)/g).filter(Boolean).map((p, i) =>
    p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p.startsWith('_') && p.endsWith('_') ? <em key={i}>{p.slice(1, -1)}</em> : <Fragment key={i}>{p}</Fragment>)
}
function Rich({ text }: { text: string }) {
  const lines = text.split('\n')
  const out: ReactNode[] = []
  let list: string[] = []
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>); list = [] } }
  for (const l of lines) {
    if (/^\s*-\s+/.test(l)) { list.push(l.replace(/^\s*-\s+/, '')); continue }
    flush()
    if (l.startsWith('> ')) out.push(<blockquote key={`q${out.length}`}>{inline(l.slice(2))}</blockquote>)
    else if (l.trim()) out.push(<p key={`p${out.length}`}>{inline(l)}</p>)
  }
  flush()
  return <>{out}</>
}

export function Assistant({ role }: { role: string }) {
  const key = `fp-as-${role}`
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>(() => { try { return JSON.parse(sessionStorage.getItem(key) ?? '[]') } catch { return [] } })
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [mic, setMic] = useState(false)
  const [speak, setSpeak] = useState(role === 'driver')
  const body = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const nav = useNavigate()
  useEffect(() => { sessionStorage.setItem(key, JSON.stringify(msgs.slice(-30))) }, [msgs])
  useEffect(() => { body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' }) }, [msgs, busy])
  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [open])

  async function ask(text: string) {
    if (!text.trim() || busy) return
    const history = msgs.map((m) => ({ role: m.role, content: m.text }))
    setMsgs((m) => [...m, { role: 'user', text }]); setQ(''); setBusy(true)
    try {
      const r: any = await post('/api/ai/copilot', { question: text, history, role: ['yard', 'insights', 'pipeline'].includes(role) ? 'supervisor' : role })
      setMsgs((m) => [...m, { role: 'assistant', text: r.answer, meta: r.engine, intent: r.intent_label ?? (r.intent ? r.intent : undefined), confidence: r.confidence, followups: r.followups, link: r.link }])
      if (speak) say(r.answer.replace(/\*\*|`|_/g, ''))
    } catch { setMsgs((m) => [...m, { role: 'assistant', text: 'The assistant could not reach the live data. Try again in a moment.' }]) } finally { setBusy(false) }
  }
  async function dictate() {
    setMic(true)
    try { const t = await listen('en-IN', setQ); if (t) await ask(t) } catch (e: any) { setMsgs((m) => [...m, { role: 'assistant', text: e.message }]) } finally { setMic(false) }
  }
  if (!open) return <button className="as-fab" onClick={() => setOpen(true)} aria-label={`Ask the ${NAME[role] ?? 'FleetPulse'} assistant`}><Bot size={17} /><span>Ask</span></button>
  const groups = GROUPS[role] ?? GROUPS.dispatcher
  return (
    <aside className="as" aria-label={`${NAME[role] ?? 'FleetPulse'} assistant`}>
      <header>
        <span className="as-mark"><Bot size={15} /></span>
        <span className="as-title"><b>{NAME[role] ?? 'FleetPulse'} assistant</b><small>reads the live stream · never acts on its own</small></span>
        {msgs.length > 0 && <button className="as-ic" onClick={() => setMsgs([])} aria-label="New conversation" title="New conversation"><RotateCcw size={14} /></button>}
        <button className="as-ic" onClick={() => setSpeak((s) => !s)} aria-label={speak ? 'Mute spoken answers' : 'Speak answers'}>{speak ? <Volume2 size={14} /> : <VolumeX size={14} />}</button>
        <button className="as-ic" onClick={() => setOpen(false)} aria-label="Close"><X size={14} /></button>
      </header>
      <div className="as-body" ref={body} aria-live="polite">
        {!msgs.length && (
          <div className="as-empty">
            <p className="as-hello"><Sparkles size={14} />Ask in your own words, or start with one of these.</p>
            {groups.map(([g, qs]) => (
              <div key={g} className="as-group"><small>{g}</small><div className="as-sugg">{qs.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div></div>
            ))}
          </div>
        )}
        {msgs.map((m, k) => (
          <div key={k} className={`as-msg ${m.role}`}>
            <div className="as-bubble"><Rich text={m.text} /></div>
            {m.role === 'assistant' && (m.intent || m.meta) && (
              <div className="as-meta">
                {m.intent && <span className="as-intent">understood: {m.intent.replace(/_/g, ' ')}</span>}
                {m.confidence != null && <span className="as-conf" title={`confidence ${Math.round(m.confidence * 100)}%`}><i style={{ width: `${Math.round(m.confidence * 100)}%` }} /></span>}
                {m.link && <button className="as-link" onClick={() => nav(m.link!)}>Open {APP[m.link.split('?')[0]] ?? 'app'}<ArrowUpRight size={12} /></button>}
              </div>
            )}
            {m.role === 'assistant' && k === msgs.length - 1 && m.followups?.length ? (
              <div className="as-sugg as-follow">{m.followups.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
            ) : null}
          </div>
        ))}
        {busy && <div className="as-typing" aria-label="Thinking"><i /><i /><i /></div>}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(q) }}>
        {canListen() && <button type="button" className={`as-ic mic ${mic ? 'on' : ''}`} onClick={dictate} aria-label="Speak your question"><Mic size={15} /></button>}
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={mic ? 'Listening…' : 'Ask anything, in your own words…'} aria-label="Question" />
        <button className="btn primary" disabled={busy || !q.trim()} aria-label="Send"><Send size={14} /></button>
      </form>
    </aside>
  )
}
