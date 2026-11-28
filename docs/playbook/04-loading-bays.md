# Loading bay (curb) SOP

Bays have capacity, maximum vehicle length and maximum dwell (30 min). An occupied bay adds its expected wait to the ETA.
If a bay feed is older than 2 minutes, availability is unknown — never assume free.
Holds are short-lived, must check the latest occupancy version and expire if not converted on arrival.
Prefer an alternative compatible bay when it saves more than 5 minutes.
