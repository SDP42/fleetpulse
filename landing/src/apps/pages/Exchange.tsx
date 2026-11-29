import { Zap } from 'lucide-react'
import { Shell } from '../Shell'
import { usePoll } from '../api'

export default function Exchange() {
  const { data: d } = usePoll<any>('/api/exchange', 4000, ['trip'])
  const book = d?.book ?? []
  return (
    <Shell theme="ops" title="Charge Exchange">
      <div className="page">
        <header className="page-h"><div><h1>Charge Exchange</h1><p>Low-reserve EVs bid for charger ports inside the Condense processor. The book clears by need (reserve gap and lateness at risk), not by who asked first, and every clear is compared with first-come-first-served on the same bids. Fills are published as <span className="mono">exchange.fill</span> on workflow.v1. Tariffs are synthetic.</p></div></header>
        <div className="grid g-3">
          <div className="card"><div className="sec">Bids in book</div><div className="num big mono">{book.length}</div></div>
          <div className="card"><div className="sec">Fills this run</div><div className="num big mono">{d?.total_fills ?? 0}</div></div>
          <div className="card"><div className="sec">Late minutes saved vs FCFS</div><div className="num big mono tone-routine">{d?.late_min_saved_vs_fcfs ?? 0}</div></div>
        </div>
        <div className="card">
          <div className="sec">Order book, ranked by need</div>
          {book.length === 0 ? <div className="empty">No EV is below reserve right now. Start a scenario run to see bids.</div> : (
            <table className="tbl"><thead><tr><th>#</th><th>Vehicle</th><th>Trip</th><th className="num">Arrival SoC</th><th className="num">Slack</th><th className="num">Priority</th><th>Matched</th><th className="num">Wait</th><th className="num">FCFS wait</th><th className="num">₹/kWh</th></tr></thead>
              <tbody>{book.map((f: any) => (
                <tr key={f.vehicle_id}><td className="mono">{f.rank}</td><td className="mono"><Zap size={12} /> {f.vehicle_id}</td><td className="mono">{f.trip_id}</td>
                  <td className="num mono">{f.arr_soc}%</td><td className="num mono">{f.slack_min}m</td><td className="num mono">{f.priority}</td>
                  <td className="mono">{f.station_id}</td><td className="num mono">{f.wait_min}m</td><td className="num mono">{f.fcfs?.wait_min ?? '—'}m</td>
                  <td className="num mono">{f.price_per_kwh} <small>×{f.tod_multiplier}</small></td></tr>))}</tbody></table>)}
        </div>
      </div>
    </Shell>
  )
}
