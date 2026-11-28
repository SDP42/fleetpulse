# Battery usage certificate

**Problem.** Lessors, financiers and insurers audit battery condition manually to price residual value.

**How** (`insights.battery_certificate`). From EV telemetry: SoH (a labelled synthetic input), deep-discharge
samples, high-temperature samples, low-SoC operation → usage score, grade A–E and a residual-value signal,
sealed with SHA-256. Inspired by usage-certificate products in the market; SoC is never used as SoH.
