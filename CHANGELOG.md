# Changelog

## 0.1.0 - 2026-06-07

Initial public release.

### Added

- `agentguard report` for local Claude Code session diagnosis.
- `agentguard digest` for cross-session waste aggregation.
- Four high-confidence detectors:
  - `repeated_read`
  - `context_bloat`
  - `failed_retry`
  - `zero_progress_loop`
- Prescription library in `prescriptions/core.yaml`.
- Finding taxonomy docs in `docs/findings/`.
- HTML, Markdown, and JSON report output.
- Local-only privacy model: no upload, no account, no telemetry.
- Claude Code cost accounting aligned with `ccusage` on real sessions.

### Notes

- v0.1 deliberately does not include watch mode. Live observation and brakes are planned for v0.2 after more real bad-session validation.
