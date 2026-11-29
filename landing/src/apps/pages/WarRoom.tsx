import { Bot, Check, Users } from 'lucide-react'
import { useState } from 'react'
import { Shell } from '../Shell'
import { post, usePoll } from '../api'
import { useToast } from '../ui'

const TONE: Record<string, string> = { lead: 'live', warn: 'warn', ok: '' }

export default function WarRoom() {
  const { data: list } = usePoll<any[]>('/api/warroom/candidates', 8000, ['trip'])
  const [d, setD] = useState<any | null>(null)
  const [busy, setBusy] = useState(false)
  const { toast, node } = useToast()
  async function convene(id: string) { setBusy(true); try { setD(await post(`/api/warroom/${id}`)) } finally { setBusy(false) } }
  async function approve() {
    try {
      await post('/api/runs/current/actions', { trip_id: d.trip_id, candidate_id: d.proposal.candidate_id, expected_version: d.state_version, action_type: 'accept' })
      toast(`Approved “${d.proposal.label}” — recorded in the Impact Scorecard`)
    } catch (e: any) { toast(e.status === 409 ? 'Evidence changed — convene again' : 'Not applied') }
  }
  return (
    <Shell theme="ops" title="War Room">
      <div className="page">
        <header className="page-h"><div><h1>Agent War Room</h1><p>Five role agents argue one at-risk delivery from live evidence, then propose one option. A human approves. Every turn is published to Kafka as <span className="mono">agent.turn</span>.</p></div></header>
        <div className="seg" style={{ flexWrap: 'wrap' }}>
          {(list ?? []).map((t) => <button key={t.trip_id} className={d?.trip_id === t.trip_id ? 'on' : ''} disabled={busy} onClick={() => convene(t.trip_id)}><Users size={13} /> {t.delivery_id} · R{t.risk}{t.late > 0 ? ` · +${t.late}m` : ''}</button>)}
        </div>
        {!d && <div className="empty">Pick a delivery to convene the room.</div>}
        {d && (
          <div className="grid g-21">
            <ol className="card rows" style={{ listStyle: 'none', margin: 0 }}>
              {d.turns.map((t: any, i: number) => (
                <li key={i} className="row" style={{ gridTemplateColumns: '28px 1fr auto' }}>
                  <Bot size={18} /><div><b>{t.agent}</b><small>{t.text}</small></div>
                  {t.prefers ? <span className={`chip ${TONE[t.stance] ?? ''}`}>backs {t.prefers}</span> : <span className={`chip ${TONE[t.stance] ?? ''}`}>{t.stance}</span>}
                </li>
              ))}
            </ol>
            <div className="card">
              <h3>Proposal</h3>
              {d.proposal ? <>
                <p style={{ fontSize: 18, fontWeight: 700, margin: '4px 0' }}>{d.proposal.label}</p>
                <p className="muted">{d.proposal.supporters} of {d.turns.length} agents back it · {d.proposal.lateness_min > 0 ? `+${Math.round(d.proposal.lateness_min)} min` : 'on time'}</p>
                <button className="btn primary" onClick={approve}><Check size={15} />Approve through the action loop</button>
              </> : <p className="muted">No feasible option — escalate.</p>}
              <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>{d.note}</p>
            </div>
          </div>
        )}
      </div>
      {node}
    </Shell>
  )
}
