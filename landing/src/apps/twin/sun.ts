// Sun position for Mumbai (NOAA-style approximation, ~0.5° accuracy). Lights the City Twin from the real sun —
// for the simulator clock when the run is simulated. Computed, not chosen.
export function sunPos(d: Date, lat = 19.076, lon = 72.877) {
  const rad = Math.PI / 180, days = d.getTime() / 864e5 - 10957.5
  const M = (357.5291 + 0.98560028 * days) * rad
  const L = (280.459 + 0.98564736 * days) * rad + (1.915 * Math.sin(M) + 0.02 * Math.sin(2 * M)) * rad
  const e = 23.439 * rad, dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L))
  const lst = (280.16 + 360.9856235 * days) * rad + lon * rad, H = lst - ra, phi = lat * rad
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H))
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI
  return { az: ((az / rad) + 360) % 360, alt: alt / rad }
}

export function lightFor(d: Date) {
  const { az, alt } = sunPos(d)
  const day = alt > 0
  return {
    az, alt, day,
    light: { anchor: 'map' as const, position: [1.4, az, Math.min(85, Math.max(25, 90 - alt))] as [number, number, number],
      color: day ? (alt < 12 ? '#ffc58a' : '#fff4e6') : '#7fa8d6', intensity: day ? 0.35 + Math.min(alt, 50) / 200 : 0.18 },
  }
}
