# Changelog

## 0.2.0 - 2026-06-08

### Added

- `agentguard watch` observe-only realtime monitoring for active Claude Code sessions.
- `watch --sample --once` for instant demo and CI-friendly smoke checks.
- `watch --session <path>`, `--project <path>`, `--budget <usd>`, `--interval <duration>`, and `--json`.
- Realtime alerts for conservative signals:
  - `failed_retry`
  - `zero_progress_loop`
  - session budget crossing

### Notes

- Watch mode does not kill, interrupt, hook, or block the agent. It only prints warnings so the human can decide whether to press Esc.
- Full session parsing supports Claude Code today. Codex and Cursor adapters are planned but not implemented.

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

- v0.1 deliberately did not include watch mode. Live observation was held for v0.2 after report/digest calibration.
