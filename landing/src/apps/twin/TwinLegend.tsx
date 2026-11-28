import { Activity, Building2, CloudRain, Hexagon } from 'lucide-react'
import type { TwinLayers } from './useTwin'
import './twin.css'

const ITEMS: [keyof TwinLayers, string, any, string][] = [
  ['trails', 'Trails', Activity, 'Comet trail per van over the last 90 s, coloured by risk band'],
  ['hex', 'Risk density', Hexagon, 'Extruded hexes: summed delivery risk of the vans inside (computed in Condense, stage E)'],
  ['infra', 'Chargers & bays', Building2, 'Charger height = queue length, colour = availability; bay height = expected wait'],
  ['hazards', 'Flood cells', CloudRain, 'Crowd-sensed flood hotspots (≥3 vans slowed in rain), pulsing'],
]

/** Layer toggles for the City Twin, top-left of the map. */
export function TwinLegend({ layers, onChange }: { layers: TwinLayers; onChange: (l: TwinLayers) => void }) {
  return (
    <div className="twin-legend" role="group" aria-label="City Twin layers">
      <span className="twin-title">City Twin</span>
      {ITEMS.map(([k, label, Icon, tip]) => (
        <button key={k} type="button" className={layers[k] ? 'on' : ''} aria-pressed={layers[k]} title={tip}
          onClick={() => onChange({ ...layers, [k]: !layers[k] })}>
          <Icon size={13} aria-hidden />{label}
        </button>
      ))}
    </div>
  )
}
