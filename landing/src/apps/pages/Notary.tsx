// /notary: tamper evidence computed inside the stream. fleetpulse-notary (a Condense transform) hashes every alert and
// workflow record and seals Merkle checkpoints chained to each other. Here you can verify any checkpoint against the
// app's event log, recompute it independently in the browser (WebCrypto), and run a tamper drill on one record.
import { Check, FileWarning, Link2, Lock, RotateCcw, ShieldCheck, X } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Shell } from '../Shell'
import { get, usePoll } from '../api'
import { CondenseTag, StateRibbon } from '../kit'
import './streamops.css'

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
async function levelsOf(leaves: string[]) {
  const levels = [leaves]
  let cur = leaves
  while (cur.length > 1) {
    const l = cur.length % 2 ? [...cur, cur[cur.length - 1]] : cur
    const next: string[] = []
    for (let i = 0; i < l.length; i += 2) next.push(await sha256(l[i] + l[i + 1]))
    levels.push(next)
    cur = next
  }
  return levels
}
const short = (h?: string | null, n = 8) => (h ? `${h.slice(0, n)}…` : '--')
const hm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour12: false, timeZone: 'Asia/Kolkata' }) : '--')

/** The Merkle tree of one checkpoint: leaves along the bottom, root on top; nodes that changed under tampering go red. */
function Tree({ levels, base, pick, picked }: { levels: string[][]; base: string[][] | null; pick: (i: number) => void; picked: number | null }) {
  if (!levels.length) return null
  const W = 760, rowH = 62, H = levels.length * rowH + 20
  const n0 = levels[0].length
  const xs = levels.map((lv, li) => lv.map((_, i) => {
    const span = W / Math.max(1, Math.ceil(n0 / 2 ** li))
    return span * i + span / 2
  }))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="nt-tree" role="img" aria-label="Merkle tree of the checkpoint">
      {levels.map((lv, li) => li > 0 && lv.map((_, i) => [2 * i, Math.min(2 * i + 1, levels[li - 1].length - 1)].map((c) => (
        <line key={`${li}-${i}-${c}`} x1={xs[li][i]} y1={H - 20 - li * rowH} x2={xs[li - 1][c]} y2={H - 20 - (li - 1) * rowH}
          stroke={base && base[li][i] !== lv[i] ? '#f0524f' : '#2e3740'} strokeWidth={base && base[li][i] !== lv[i] ? 1.6 : 1} />
      ))))}
      {levels.map((lv, li) => lv.map((h, i) => {
        const bad = base && base[li][i] !== h
        const top = li === levels.length - 1
        const leaf = li === 0
        const r = top ? 15 : leaf ? 7 : 9
        return (
          <g key={`${li}-${i}`} transform={`translate(${xs[li][i]},${H - 20 - li * rowH})`} onClick={leaf ? () => pick(i) : undefined} style={{ cursor: leaf ? 'pointer' : 'default' }}>
            <circle r={r} fill={bad ? '#3a1514' : top ? '#16201a' : '#12171c'} stroke={bad ? '#f0524f' : top ? '#4fd18b' : picked === i && leaf ? '#4cc9f0' : '#5f6870'} strokeWidth={top || bad || (leaf && picked === i) ? 1.8 : 1} />
            {(top || (!leaf && levels[li].length <= 6)) && <text y={top ? -22 : -14} textAnchor="middle" fill={bad ? '#f0524f' : '#9aa2a9'} fontFamily="B612 Mono, monospace" fontSize={top ? 11 : 9}>{h.slice(0, top ? 12 : 6)}</text>}
          </g>
        )
      }))}
      <text x={6} y={14} fill="#6b747c" fontFamily="B612 Mono, monospace" fontSize={10}>MERKLE ROOT</text>
      <text x={6} y={H - 4} fill="#6b747c" fontFamily="B612 Mono, monospace" fontSize={10}>RECORDS (click one to tamper)</text>
    </svg>
  )
}

export default function Notary() {
  const { data } = usePoll<any>('/api/notary', 4000, ['notary'])
  const cps: any[] = data?.checkpoints ?? []
  const [sel, setSel] = useState<any | null>(null)
  const [srv, setSrv] = useState<any | null>(null)
  const [detail, setDetail] = useState<any | null>(null)
  const [base, setBase] = useState<string[][] | null>(null)
  const [levels, setLevels] = useState<string[][]>([])
  const [texts, setTexts] = useState<string[]>([])
  const [picked, setPicked] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (!sel && cps.length) open(cps[0]) }, [cps.length])

  const open = async (cp: any) => {
    setSel(cp); setSrv(null); setPicked(null); setBusy(true)
    try {
      const [v, d] = await Promise.all([get<any>(`/api/notary/${cp.seq}/verify?h=${cp.hash.slice(0, 12)}`), get<any>(`/api/notary/${cp.seq}/leaves?h=${cp.hash.slice(0, 12)}`)])
      setSrv(v); setDetail(d)
      const t = d.leaves.map((x: any) => x.canonical ?? '')
      setTexts(t)
      const lv = await levelsOf(await Promise.all(t.map((x: string) => sha256(x))))
      setBase(lv); setLevels(lv)
    } finally { setBusy(false) }
  }
  const recompute = async (next: string[]) => { setTexts(next); setLevels(await levelsOf(await Promise.all(next.map((x) => sha256(x))))) }
  const tamper = (i: number) => {
    setPicked(i)
    const t = texts[i]
    const m = t.match(/(\d)(?=[,}\]])/) // flip the last digit of the first number we find
    const altered = m ? t.replace(m[0], String((Number(m[1]) + 1) % 10)) : t.replace('"', '"~')
    const next = [...texts]; next[i] = altered
    recompute(next)
  }
  const reset = () => { setPicked(null); if (detail) recompute(detail.leaves.map((x: any) => x.canonical ?? '')) }
  const root = levels.at(-1)?.[0]
  const browserOk = sel && base && root === sel.merkle_root
  const tampered = base && root !== base.at(-1)?.[0]
  const chainOk = useMemo(() => cps.every((c) => c.linked), [cps])
  const tf = data?.transform

  return (
    <Shell theme="ops" title="Notary">
      <div className="page so">
        <header className="so-head">
          <div>
            <h1>Notary chain</h1>
            <p className="muted">Every alert and partner request is hashed inside the stream by the <b>fleetpulse-notary</b> transform and sealed into Merkle checkpoints, each chained to the last. Change one record anywhere after Condense saw it and the proof breaks.</p>
            <div className="so-tags">
              <StateRibbon state={tf?.state === 'live' ? 'live' : 'unknown'}>{tf?.runtime ?? 'waiting'}</StateRibbon>
              <CondenseTag runtime={tf?.runtime} />
              <span className="mono muted">alerts.v1 + workflow.v1 → state.v1</span>
            </div>
          </div>
          <dl className="so-stats">
            <div><dt>Checkpoints</dt><dd>{cps.length || '--'}</dd></div>
            <div><dt>Records sealed</dt><dd>{data?.sealed_records ?? '--'}</dd></div>
            <div><dt>Chain</dt><dd className={chainOk ? 'ok' : 'bad'}>{cps.length ? (chainOk ? 'linked' : 'gap') : '--'}</dd></div>
            <div><dt>Head</dt><dd className="mono">{short(data?.head, 10)}</dd></div>
          </dl>
        </header>

        <div className="nt-chain" role="list" aria-label="Sealed checkpoints, newest first">
          {cps.length === 0 && <p className="empty">Waiting for the first seal (every 20 records or 15 s).</p>}
          {cps.map((c, i) => (
            <motion.button key={c.hash} role="listitem" layout initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className={`nt-block ${sel?.hash === c.hash ? 'on' : ''}`} onClick={() => open(c)}>
              <span className="nt-seq"><Lock size={12} />#{c.seq}</span>
              <b className="mono">{short(c.hash, 10)}</b>
              <span className="mono muted">root {short(c.merkle_root, 8)}</span>
              <span className="nt-meta"><span>{c.count} records</span><span className="mono">{hm(c.event_time)}</span></span>
              {i < cps.length - 1 && <i className={`nt-link ${c.linked ? '' : 'broken'}`} aria-hidden><Link2 size={12} /></i>}
            </motion.button>
          ))}
        </div>

        {sel && (
          <div className="so-grid nt-detail">
            <section className="card">
              <h3><ShieldCheck size={14} />Checkpoint #{sel.seq}</h3>
              <dl className="ins-kv">
                <div><dt>Hash</dt><dd className="mono">{short(sel.hash, 24)}</dd></div>
                <div><dt>Previous</dt><dd className="mono">{short(sel.prev_hash, 24)}</dd></div>
                <div><dt>Merkle root</dt><dd className="mono">{short(sel.merkle_root, 24)}</dd></div>
                <div><dt>Sealed by</dt><dd className="mono">{sel.sealed_by}</dd></div>
              </dl>
              <div className="nt-verdicts">
                <div className={srv ? (srv.ok ? 'ok' : 'bad') : ''}>
                  {srv ? (srv.ok ? <Check size={15} /> : <X size={15} />) : <span className="skel" style={{ width: 15, height: 15 }} />}
                  <span><b>Event log</b><small>{srv ? (srv.ok ? `all ${srv.leaves.length} records match` : `${srv.mismatched} changed, ${srv.missing} missing`) : busy ? 'checking…' : '--'}</small></span>
                </div>
                <div className={base ? (browserOk && !tampered ? 'ok' : 'bad') : ''}>
                  {base ? (browserOk && !tampered ? <Check size={15} /> : <X size={15} />) : <span className="skel" style={{ width: 15, height: 15 }} />}
                  <span><b>Your browser</b><small>{base ? (tampered ? `root ${short(root, 10)} no longer matches` : browserOk ? 'WebCrypto recomputed the same root' : 'root differs') : 'computing…'}</small></span>
                </div>
              </div>
              <div className="nt-drill">
                <p className="muted"><FileWarning size={13} /> <b>Tamper drill:</b> click any record in the tree (or the list) to change one digit in it, here in your browser only. Watch the red path climb to the root.</p>
                {tampered && <button className="btn" onClick={reset}><RotateCcw size={14} />Restore the original record</button>}
              </div>
            </section>
            <section className="card">
              <h3>Merkle tree, {levels[0]?.length ?? 0} records</h3>
              <Tree levels={levels} base={base} pick={tamper} picked={picked} />
              <ol className="nt-leaves">
                {sel.leaves && null}
                {detail?.leaves?.map((x: any, i: number) => (
                  <li key={x.event_id} className={`${picked === i ? 'on' : ''} ${base && levels[0] && base[0][i] !== levels[0][i] ? 'bad' : ''}`} onClick={() => tamper(i)}>
                    <span className="mono">{x.event_type}</span><span className="mono muted">{x.event_id}</span><em className="mono">{short(levels[0]?.[i], 8)}</em>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </div>
    </Shell>
  )
}
