# AgentGuard

Local diagnostics and prescriptions for AI coding agents: see where your agent wasted money or time, then get the one-line fix that prevents it next time.

![AgentGuard report screenshot](assets/agentguard-report.png)

AgentGuard reads local Claude Code session logs, finds high-confidence waste patterns, and turns them into actionable prescriptions. v0.1 ships `report` and `digest`; live `watch` mode is intentionally held for v0.2 until the detectors are validated on more real bad sessions.

## Why This Exists

AI coding agents can burn real money while doing things a human would stop quickly:

- running the same failing test five times
- dumping huge test logs back into context
- rereading the same unchanged file
- looping without a successful edit

Cost dashboards tell you *what you spent*. AgentGuard tells you *why it was wasted* and *what to change so it stops happening*.

## AgentGuard vs ccusage

AgentGuard is not trying to replace [ccusage](https://github.com/ryoppippi/ccusage).

| Tool | Job |
|---|---|
| `ccusage` | Accounting: daily/monthly/session spend, token totals, model usage |
| `AgentGuard` | Diagnostics: waste causes, evidence, prescriptions, cross-session repair list |

They work well together. AgentGuard aligns its Claude Code cost accounting with `ccusage` so the headline numbers are reproducible, then adds the diagnostic layer on top.

## 30-Second Start

```bash
# Diagnose the latest Claude Code session
npx agentguard report --latest

# Render a screenshot-ready HTML report
npx agentguard report --latest --html --out agentguard-report.html

# Aggregate waste across local sessions
npx agentguard digest --since 30d
```

Global install works too:

```bash
npm i -g agentguard
agentguard report --latest
agentguard digest
```

## What It Detects

| Detector | What it means | Typical fix |
|---|---|---|
| `repeated_read` | Same unchanged file read repeatedly | Put stable facts in `CLAUDE.md` / `AGENTS.md`, or summarize long files once |
| `context_bloat` | Huge or repeated tool output | Use quiet test reporters, `tail`, `grep`, or failure summaries |
| `failed_retry` | Same command/tool fails repeatedly | Stop, summarize the error, check prerequisites, narrow the reproduction |
| `zero_progress_loop` | Similar tool steps without successful writes | Interrupt and force a smaller next step or a new hypothesis |

Each finding includes evidence, estimated marginal waste, and a prescription linked to `docs/findings/`.

## Report Mode

```bash
agentguard report --latest
agentguard report ~/.claude/projects/.../session.jsonl --html --out report.html
agentguard report ~/.claude/projects/.../session.jsonl --json
```

Reports answer:

- How much did the session cost?
- How much looks like high-confidence waste?
- What was the likely cause?
- When should you have interrupted?
- What one-line project rule or command change prevents it?

## Digest Mode

```bash
agentguard digest
agentguard digest --since 30d
agentguard digest --by waste
agentguard digest --by cost
agentguard digest --json
```

Digest scans `~/.claude/projects`, runs the same detectors on every session, and produces a prioritized repair list:

```text
Last 30 days: 42 sessions, spent $210, estimated waste $74 (35%)

1. Large test output not summarized   $31   Fix: configure quiet reporter
2. Repeated large file reads          $22   Fix: summarize in CLAUDE.md
3. Failed retry loops                 $13   Fix: stop after third identical failure
```

## Privacy

AgentGuard is local-only:

- no accounts
- no telemetry
- no uploads
- no code or conversation leaves your machine

It reads local JSONL logs and writes reports where you tell it to.

## Accuracy Notes

- Claude Code usage is deduplicated by `requestId` and matched against `ccusage` on real sessions.
- Session total cost uses billing-style usage tokens.
- Waste cost uses marginal accounting: tool result content, assistant output, and cache creation. It deliberately excludes cumulative input and cache read so loops do not explode into fake million-token waste.
- v0.1 supports Claude Code logs. Codex/Cursor support can be added behind adapters later.

## Local Development

```bash
npm install
npm run check
```

Generate the demo report and screenshot used in this README:

```bash
npx playwright install chromium
npm run demo
# or
make demo
```

Outputs:

- `assets/agentguard-report.html`
- `assets/agentguard-report.md`
- `assets/agentguard-report.png`

## Roadmap

- v0.1: local report + digest + prescriptions
- v0.2: observe-only `watch` mode for active sessions
- v0.3: optional brakes/hooks after real-world false-positive calibration

## License

MIT
