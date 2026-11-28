# Driver fair-score

**Problem.** Telematics scores blame drivers for harsh braking that the city caused.

**How** (`insights.driver_fair_score`). Each harsh event gets a context discount from what the stream
already knows at that moment: segment congestion (50 %), rain (30 %), other vehicles braking at the same
place (20 %), capped at 80 %. Output: raw score, fair score, per-event context, coaching note.

**Use.** Coaching conversations only — not evidence of misconduct, not for insurance pricing without consent.
