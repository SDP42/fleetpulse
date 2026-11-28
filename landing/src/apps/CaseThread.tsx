// The shared story of one delivery, read by every persona: what the stream saw, who decided what, who was told.
import { Bot, Building, CheckCircle2, Circle, Headset, Radio, Truck, User, UserCog } from 'lucide-react'
import { ist, usePoll } from './api'
import './case.css'

const STAGE: Record<string, string> = { assigned: 'Assigned', en_route: 'En route', risk_detected: 'Risk seen', decision: 'Decided', driver_notified: 'Driver told', customer_informed: 'Customer told', delivered: 'Delivered' }
const WHO: Record<string, { icon: any; label: string }> = {
  stream: { icon: Radio, label: 'Stream' }, dispatcher: { icon: Headset, label: 'Dispatcher' }, automation: { icon: Bot, label: 'Automation' },
  customer: { icon: User, label: 'Customer' }, driver: { icon: Truck, label: 'Driver' }, supervisor: { icon: UserCog, label: 'Supervisor' },
}

export function CaseThread({ tripId, viewer, compact = false, limit = 8 }: { tripId?: string | null; viewer: string; compact?: boolean; limit?: number }) {
  const { data, error } = usePoll<any>(tripId ? `/api/cases/${tripId}` : null, 3000, ['change', 'automation', 'command', 'broadcast', 'alert'])
  if (!tripId) return null
  if (error && !data) return <div className="empty">Case not available yet.</div>
  if (!data) return <div className="skel" style={{ height: 90 }} />
  const evs = [...data.events].reverse().slice(0, limit)
  return (
    <div className={`case ${compact ? 'compact' : ''}`}>
      <ol className="case-stages" aria-label="Delivery progress">
        {data.stages.map((s: any) => (
          <li key={s.id} className={s.done ? 'done' : ''}>{s.done ? <CheckCircle2 size={14} /> : <Circle size={14} />}<span>{STAGE[s.id]}</span></li>
        ))}
      </ol>
      <ol className="case-evs">
        {evs.map((e: any, k: number) => {
          const W = WHO[e.actor] ?? { icon: Building, label: e.actor }
          const mine = e.seen_by?.includes(viewer)
          return (
            <li key={k} className={mine ? 'mine' : ''}>
              <span className={`case-who a-${e.actor}`}><W.icon size={13} /></span>
              <div>
                <b>{e.title}</b>
                <small>{W.label} · {ist(e.at)}{e.status ? ` · ${e.status.replace('_', ' ')}` : ''} · <span className="mono">{e.topic}</span>{!compact && e.seen_by ? ` · seen by ${e.seen_by.join(', ')}` : ''}</small>
              </div>
            </li>
          )
        })}
        {!evs.length && <li className="muted">No decisions yet. The stream is watching this delivery.</li>}
      </ol>
    </div>
  )
}
