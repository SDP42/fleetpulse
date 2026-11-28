# Security policy

## Supported versions
Only the latest commit on `main` is supported.

## Reporting a vulnerability
Please **do not open a public issue**. Use GitHub's private vulnerability reporting (Security → Report a vulnerability)
or message a maintainer privately. Include the affected file or endpoint, steps to reproduce and the impact. We aim to
acknowledge within 72 hours.

## Design notes
- No credentials are stored in the repository; Kafka and API credentials are environment variables in a git-ignored `.env`.
- All data is synthetic. Customer tracking links are signed; driver identity and exact van position are never exposed
  to customers.
- The assistant and copilot are read-only: SQL access is a single read-only `SELECT`/`WITH` statement on a read-only
  connection, and no tool can execute actions.
- Decision integrity: the audit ledger is a hash chain (`/api/ledger/verify`) and the `fleetpulse-notary` transform
  seals alert and workflow records into Merkle checkpoints verifiable from the event log and in the browser.
