// PulseChat — fictional delivery-conversation app (its own chat UI, not any real messenger's look).
// Signature: a proactive "running late" message written from the transform's numbers, with quick replies
// keep / reschedule / safe-drop that travel back through Condense and move the ETA or the promise.
import { useState } from 'react'
import { ist } from '../../apps/api'
import { Blank, CloneShell, useClone } from '../CloneShell'

export default function PulseChat() {
  const { board, flash, busy, act } = useClone('pulsechat')
  const items = board?.items ?? []
  const [sel, setSel] = useState<string | null>(null)
  const cur = items.find((i) => i.subject === sel) ?? items[0]
  const replies: Record<string, string> = { kept: 'Keep my slot, I will wait.', 'safe-drop': 'Leave it with the security desk (safe-drop).', rescheduled: 'Move it later, 45 minutes is fine.' }
  return (
    <CloneShell name="pulsechat" nav={['Conversations', 'Templates', 'Opt-outs']} board={board} flash={flash}
      inbox={(i) => <span><b>{i.payload.customer ?? i.subject}</b> · running {Math.round(i.payload.lateness_min)} min late</span>}
      facts={[['Conversations', items.length], ['Awaiting reply', items.filter((i) => i.status === 'new').length, items.some((i) => i.status === 'new') ? 'warn' : undefined],
        ['Kept slot', items.filter((i) => i.status === 'kept').length], ['Rescheduled', items.filter((i) => i.status === 'rescheduled').length], ['Safe-drop', items.filter((i) => i.status === 'safe-drop').length, 'ok']]}>
      {(tab) => tab === 'Templates' ? (
        <>
          <div className="cl-h1"><h1>Message templates</h1><p>Filled from the transform's live numbers; never sent for delays under 10 minutes.</p></div>
          <table className="cl-table"><thead><tr><th>Trigger</th><th>Message</th><th>Quick replies</th></tr></thead><tbody>
            <tr><td><span className="cl-pill warn">Late ≥ 10 min</span></td><td>Your order {'{order}'} is running about <b>{'{n}'} min</b> late. New arrival window: <b>{'{from}–{to}'}</b>. What works for you?</td><td>Keep slot · Later (+45 min) · Safe-drop</td></tr>
            <tr><td><span className="cl-pill brand">Window moved again</span></td><td>Update: still about {'{n}'} min late, window {'{from}–{to}'}.</td><td>—</td></tr>
            <tr><td><span className="cl-pill ok">Reply received</span></td><td>Thanks — your choice reached the driver and dispatch.</td><td>—</td></tr>
          </tbody></table>
        </>
      ) : tab === 'Opt-outs' ? (
        <Blank name="pulsechat" title="No customers have opted out">Customers can reply STOP to any proactive update; they then only see their tracking link.</Blank>
      ) : (
        <div className="pc">
          <ul className="pc-list" aria-label="Conversations">
            {items.map((i) => (
              <li key={i.id}><button className={cur?.id === i.id ? 'on' : ''} onClick={() => setSel(i.subject)}>
                <b>{i.payload.customer ?? i.subject}</b><small>{i.subject} · {i.status === 'new' ? 'awaiting reply' : i.status}</small>
              </button></li>
            ))}
            {!items.length && <li><Blank name="pulsechat" title="No conversations yet">Messages start when a delivery runs 10+ minutes late.</Blank></li>}
          </ul>
          {cur && (
            <section className="pc-thread" aria-label={`Conversation about ${cur.subject}`}>
              <header><b>{cur.payload.customer ?? 'Customer'}</b><small>{cur.subject} · promised {ist(cur.payload.deadline)}</small></header>
              <div className="pc-msgs">
                {[...(cur.payload.history ?? []), cur.payload]
                  .map((h: any) => ({ late: Math.round(h.lateness_min ?? cur.payload.lateness_min), w: h.window ?? cur.payload.window, at: h.event_time }))
                  .filter((m, k, a) => k === 0 || m.late !== a[k - 1].late || ist(m.w?.[1]) !== ist(a[k - 1].w?.[1])) // only messages that say something new
                  .slice(-3).map((m, k, a) => (
                    <p key={k} className="pc-bot">{k > 0 ? 'Update: ' : ''}Your order {cur.subject} is running about <b>{m.late} min</b> late. {k === a.length - 1 ? 'New arrival window' : 'Window was'}: <b>{ist(m.w?.[0])}–{ist(m.w?.[1])}</b>.{k === a.length - 1 ? ' What works for you?' : ''}</p>
                  ))}
                {(cur.payload.verb === 'pre_arrival_check' || (cur.payload.history ?? []).some((h: any) => h.verb === 'pre_arrival_check')) && (
                  <p className="pc-bot pc-fa"><b>Before we arrive:</b> we may reach you after your receiving desk closes{(cur.payload.factors ?? []).includes('LATE_AND_UNACKNOWLEDGED') ? ', and the slot is not confirmed yet' : ''}.
                    To avoid a failed first attempt you can choose {cur.payload.options?.includes('safe_drop') ? 'a safe-drop or ' : ''}a later slot.
                    <small>First-Attempt Guard · computed in Condense{cur.payload.first_attempt_risk != null ? ` · risk ${Math.round(cur.payload.first_attempt_risk * 100)}` : ''}</small></p>
                )}
                {cur.status !== 'new' && <p className="pc-me">{replies[cur.status] ?? cur.status}</p>}
                {cur.status !== 'new' && <p className="pc-sys">Sent to FleetPulse as an event; the delivery plan updates within seconds.</p>}
              </div>
              {cur.status === 'new' && (
                <div className="pc-quick">
                  <button className="cl-btn" disabled={!!busy} onClick={() => act(cur, 'keep')}>Keep slot</button>
                  <button className="cl-btn" disabled={!!busy} onClick={() => act(cur, 'reschedule', { minutes: 45 })}>Later (+45 min)</button>
                  {(cur.payload.options ?? ['safe_drop']).includes('safe_drop') && <button className="cl-btn pri" disabled={!!busy} onClick={() => act(cur, 'safe_drop')}>Safe-drop</button>}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </CloneShell>
  )
}
