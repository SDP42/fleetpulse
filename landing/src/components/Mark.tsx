/** FleetPulse mark: the existing twin-stroke glyph, drawn in the normal-state green. */
export function Mark({ size = 22, color = 'var(--c-normal)' }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden>
      <path d="M5 29l12-18h7L12 29zm13 0l12-18h7L25 29z" fill={color} />
    </svg>
  )
}
