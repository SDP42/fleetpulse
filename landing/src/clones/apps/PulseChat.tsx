// PulseChat — fictional delivery-conversation app (its own chat UI, not any real messenger's look).
// Signature: a proactive "running late" message written from the transform's numbers, with quick replies
// keep / reschedule / safe-drop that travel back through Condense and move the ETA or the promise.
import { useState } from 'react'
import { ist } from '../../apps/api'
import { CloneShell, useClone } from '../CloneShell'

export default function PulseChat() {
  const { board, flash, busy, act } = useClone('pulsechat')
  const items = board?.items ?? []
  const [sel, setSel] = useState<string | null>(null)
  const cur = items.find((i) => i.subject === sel) ?? items[0]
  const replies: Record<string, string> = { kept: 'Keep my slot, I will wait.', 'safe-drop': 'Leave it with the security desk (safe-drop).', rescheduled: 'Move it later, 45 minutes is fine.' }
  return (
    <CloneShell name="pulsechat" nav={['Conversations', 'Templates', 'Opt-outs']} board={board} flash={flash}
      inbox={(i) => <span><b>{i.payload.customer ?? i.subject}</b> · running {Math.round(i.payload.lateness_min)} min late</span>}>
      {(tab) => tab !== 'Conversations' ? <div className="cl-card"><h3>{tab}</h3><p className="cl-empty">Messages are generated from the delivery's live window; customers can opt out of proactive updates.</p></div> : (
        <div className="pc">
          <ul className="pc-list" aria-label="Conversations">
            {items.map((i) => (
              <li key={i.id}><button className={cur?.id === i.id ? 'on' : ''} onClick={() => setSel(i.subject)}>
                <b>{i.payload.customer ?? i.subject}</b><small>{i.subject} · {i.status === 'new' ? 'awaiting reply' : i.status}</small>
              </button></li>
            ))}
            {!items.length && <li className="cl-empty">No delays worth a message yet. Messages start when a delivery runs 10+ min late.</li>}
          </ul>
          {cur && (
            <section className="pc-thread" aria-label={`Conversation about ${cur.subject}`}>
              <header><b>{cur.payload.customer ?? 'Customer'}</b><small>{cur.subject} · promised {ist(cur.payload.deadline)}</small></header>
              <div className="pc-msgs">
                {[...(cur.payload.history ?? []), cur.payload].slice(-3).map((h: any, k: number) => (
                  <p key={k} className="pc-bot">Your order {cur.subject} is running about <b>{Math.round(h.lateness_min ?? cur.payload.lateness_min)} min</b> late. New arrival window: <b>{ist(cur.payload.window?.[0])}–{ist(cur.payload.window?.[1])}</b>. What works for you?</p>
                ))}
                {cur.status !== 'new' && <p className="pc-me">{replies[cur.status] ?? cur.status}</p>}
                {cur.status !== 'new' && <p className="pc-sys">Sent to FleetPulse as an event; the delivery plan updates within seconds.</p>}
              </div>
              {cur.status === 'new' && (
                <div className="pc-quick">
                  <button className="cl-btn" disabled={!!busy} onClick={() => act(cur, 'keep')}>Keep slot</button>
                  <button className="cl-btn" disabled={!!busy} onClick={() => act(cur, 'reschedule', { minutes: 45 })}>Later (+45 min)</button>
                  <button className="cl-btn pri" disabled={!!busy} onClick={() => act(cur, 'safe_drop')}>Safe-drop</button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </CloneShell>
  )
}
