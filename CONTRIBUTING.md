# Contributing to AgentGuard

Thanks for helping build the agent waste rulebook. AgentGuard is most valuable when real users contribute detector patterns, prescriptions, and examples from sessions that actually went wrong.

## Development Setup

```bash
npm install
npm run check
```

Use Node 20 or newer.

## Project Shape

- `src/analysis/detectors.ts`: detector logic
- `src/analysis/report.ts`: single-session report assembly and waste de-duplication
- `src/analysis/digest.ts`: cross-session aggregation
- `prescriptions/core.yaml`: user-facing fixes for findings
- `docs/findings/*.md`: taxonomy pages explaining each waste pattern
- `fixtures/*.jsonl` and `test/*.ts`: regression coverage

## Adding a Detector

A detector should be conservative. A false positive in a live agent workflow is expensive, so v0.1 favors high-confidence offline findings.

1. Add or extend logic in `src/analysis/detectors.ts`.
2. Return a `Finding` with:
   - `detector`: stable snake_case id
   - `severity`: `info`, `warn`, or `critical`
   - `confidence`: `high`, `medium`, or `low`
   - `title`: short human-readable finding
   - `evidence`: concrete sequence numbers and details
   - `prescriptionId`: id from `prescriptions/core.yaml`
   - `wastedTokens` and `wastedCost`: marginal waste only
   - `wastedEventIds`: event ids for de-duplication
   - `data`: structured fields used by prescriptions
3. Add a fixture that triggers the detector.
4. Add or update tests.
5. Document the taxonomy in `docs/findings/<detector>.md`.

Important accounting rule: waste must use marginal accounting. Do not count cumulative `input_tokens` or `cache_read_input_tokens` as waste. Prefer tool result content, assistant output, and cache creation when assigning wasted tokens.

## Adding a Prescription

Prescriptions live in `prescriptions/core.yaml`.

```yaml
- id: fix-example
  detector: example_detector
  when: "groupKey matches /test/i"
  message: "The command `{groupKey}` repeated {count} times. Use a quieter reporter."
  doc: "docs/findings/example-detector.md"
```

Rules:

- Keep messages actionable and specific.
- Prefer a one-line fix the user can add to `CLAUDE.md`, `AGENTS.md`, or a command.
- Use placeholders from `finding.data`, such as `{groupKey}`, `{count}`, `{wastedTokens}`, or `{wastedCost}`.
- Use `when` only when one detector needs different fixes for different cases.

## Adding a Finding Doc

Every detector should have a short taxonomy page in `docs/findings/`.

Use this structure:

```md
# detector_name

## Symptom

What the user sees.

## Why It Wastes Money

Why this burns tokens, time, or attention.

## How To Fix It

Concrete project rule, command change, ignore rule, or workflow change.
```

## Fixtures

Synthetic fixtures are welcome, but real bad sessions are more valuable after sanitization.

If you are not ready to open a PR, open a "Bad agent session" issue with a minimal sanitized slice. Those reports help tune existing detectors and decide which prescriptions deserve first-class support.

Before contributing a real session:

- remove secrets, customer data, proprietary paths, and personal content
- keep enough structure to preserve tool sequence, usage fields, and failure pattern
- prefer a minimal slice that reproduces the finding

## Pull Request Checklist

- `npm run check` passes
- New detector or prescription has a fixture
- New detector has a taxonomy doc
- No real `.claude` logs or private session data are committed
- README or launch docs are updated if user-facing behavior changed
