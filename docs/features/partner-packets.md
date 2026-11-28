# Partner packets

Documents other companies assemble by hand today, generated from stream evidence (`partners.py`).
Partner APIs are mocked; payloads are illustrative.

| Packet | For | Content |
|---|---|---|
| Insurer FNOL | Insurer | Harsh event, ±60 s speed trace, consistency checks, near-miss vs impact |
| Warranty pre-assessment | OEM / dealer | Thermal history, RPM, fault codes, misuse indicators → defect-likely; dealer slot draft |
| Carbon ledger | Shipper ESG | GLEC/ISO 14083-style WTW kgCO2e and avoided emissions vs diesel |
| E-way bill Part-B | GST / transporter | Vehicle-number update after reassignment (reason 2, transhipment) |
| Customer ETA | End customer | Proactive message in English, Hindi or Marathi |
| Charger slot request | CPO | OCPI-2.2.1-style ReserveNow proposal |
| City waterlogging feed | Municipal control room | Anonymised hotspot alerts (counts only) |

All sealed packets carry a SHA-256 digest. Emission factors are illustrative (India grid ~0.716 kgCO2e/kWh).
