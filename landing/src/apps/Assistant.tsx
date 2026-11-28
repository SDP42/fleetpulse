// Role-based assistant: every persona gets a copilot scoped to its job; voice in, optional voice out.
import { Bot, Mic, Send, Volume2, VolumeX, X } from 'lucide-react'
import { useState } from 'react'
import { post } from './api'
import { canListen, listen, say } from './speech'

const SUGGEST: Record<string, string[]> = {
  supervisor: ['What should I fix first right now?', 'Which van should be pulled from service?', 'Any flooding in the city?'],
  dispatcher: ['Which delivery is most at risk and what should I do?', 'Why is DL-17 late?', 'What if we had acted 3 minutes earlier on TR-09?'],
  driver: ['What is my next stop?', 'Any hazards on my route?', 'How much battery do I have?'],
  customer: ['When will my parcel arrive?', 'Can I change the delivery time?'],
  fleet: ['Which vans should be pulled now?', 'Why is EV-07 flagged?'],
  energy: ['Which EVs are free right now?', 'Who arrives below reserve?'],
  safety: ['Who had the most harsh-braking events and why?'],
  city: ['Is there flooding right now?', 'What is the air quality?'],
  yard: ['Which bay is free next?'],
  insights: ['How is on-time performance this run?'],
}
const NAME: Record<string, string> = { supervisor: 'Command', dispatcher: 'Dispatch', driver: 'Driver', customer: 'Customer', fleet: 'Fleet', energy: 'Energy', safety: 'Safety', city: 'City', yard: 'Yard', insights: 'Insights' }

export function Assistant({ role }: { role: string }) {
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<{ role: 'user' | 'assistant'; text: string; meta?: string }[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [mic, setMic] = useState(false)
  const [speak, setSpeak] = useState(role === 'driver')
  async function ask(text: string) {
    if (!text.trim()) return
    const history = msgs.map((m) => ({ role: m.role, content: m.text }))
    setMsgs((m) => [...m, { role: 'user', text }]); setQ(''); setBusy(true)
    try {
      const r: any = await post('/api/ai/copilot', { question: text, history, role: role === 'yard' || role === 'insights' ? 'supervisor' : role })
      setMsgs((m) => [...m, { role: 'assistant', text: r.answer, meta: `${r.engine}${r.trace?.length ? ' · ' + r.trace.map((t: any) => t.tool).join(' → ') : ''}` }])
      if (speak) say(r.answer)
    } catch { setMsgs((m) => [...m, { role: 'assistant', text: 'Assistant unavailable right now.' }]) } finally { setBusy(false) }
  }
  async function dictate() {
    setMic(true)
    try { const t = await listen('en-IN', setQ); if (t) await ask(t) } catch (e: any) { setMsgs((m) => [...m, { role: 'assistant', text: e.message }]) } finally { setMic(false) }
  }
  if (!open) return <button className="as-fab" onClick={() => setOpen(true)} aria-label={`Ask the ${NAME[role]} assistant`}><Bot size={18} /><span>Ask</span></button>
  return (
    <aside className="as" aria-label={`${NAME[role]} assistant`}>
      <header>
        <Bot size={16} /><b>{NAME[role]} assistant</b>
        <span className="muted">scoped to your role · live data</span>
        <button className="as-ic" onClick={() => setSpeak((s) => !s)} aria-label={speak ? 'Mute spoken answers' : 'Speak answers'}>{speak ? <Volume2 size={15} /> : <VolumeX size={15} />}</button>
        <button className="as-ic" onClick={() => setOpen(false)} aria-label="Close"><X size={15} /></button>
      </header>
      <div className="as-body">
        {!msgs.length && <div className="as-sugg">{(SUGGEST[role] ?? SUGGEST.dispatcher).map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>}
        {msgs.map((m, k) => (
          <div key={k} className={`as-msg ${m.role}`}>
            <div>{m.text.split('\n').map((l, i) => <p key={i}>{l.replace(/\*\*/g, '')}</p>)}</div>
            {m.meta && <small className="mono">{m.meta}</small>}
          </div>
        ))}
        {busy && <div className="skel" style={{ height: 40 }} />}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(q) }}>
        {canListen() && <button type="button" className={`as-ic mic ${mic ? 'on' : ''}`} onClick={dictate} aria-label="Speak your question"><Mic size={16} /></button>}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mic ? 'Listening…' : 'Ask anything about your work…'} aria-label="Question" />
        <button className="btn primary" disabled={busy || !q.trim()} aria-label="Send"><Send size={14} /></button>
      </form>
    </aside>
  )
}
