# AgentGuard

[![CI](https://github.com/wxggzz/agentguard/actions/workflows/ci.yml/badge.svg)](https://github.com/wxggzz/agentguard/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/agentguard.svg)](https://www.npmjs.com/package/agentguard)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Your AI coding agent just burned tokens rerunning the same failed test. AgentGuard shows where the waste happened and what one-line fix prevents it next time.

Works with Claude Code today. Codex support is planned. Local-only. Cost totals match `ccusage`.

![AgentGuard report screenshot](assets/agentguard-report.png)

AgentGuard reads local Claude Code session logs, finds high-confidence waste patterns, and turns them into actionable prescriptions. It ships `report`, `digest`, and observe-only `watch` mode.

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

## Install

AgentGuard is distributed as an npm CLI. You can run it without installing:

```bash
npx agentguard report --latest
```

Or install it globally:

```bash
npm i -g agentguard
agentguard report --latest
```

## Supported Agents

| Agent | Status | What Works |
|---|---|---|
| Claude Code | Supported today | `report`, `digest`, `watch`, `demo` |
| Codex | Planned | Adapter not implemented yet |
| Cursor | Planned | Adapter not implemented yet |

AgentGuard currently reads Claude Code JSONL logs under `~/.claude/projects/**/*.jsonl`. Codex users can run the CLI and the bundled sample, but AgentGuard does not yet parse Codex sessions.

## 30-Second Start

```bash
# No Claude Code logs yet? Try the bundled sanitized bad session.
npx agentguard report --sample
npx agentguard watch --sample --once
npx agentguard demo

# Diagnose the latest Claude Code session
npx agentguard report --latest

# Render a screenshot-ready HTML report
npx agentguard report --latest --html --out agentguard-report.html

# Aggregate waste across local sessions
npx agentguard digest --since 30d

# Watch the active Claude Code session without auto-interrupting it
npx agentguard watch
```

Global install works too:

```bash
npm i -g agentguard
agentguard report --sample
agentguard report --latest
agentguard digest
agentguard watch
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

`--latest` means the newest Claude Code JSONL file under `~/.claude/projects`.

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

## Watch Mode

```bash
agentguard watch
agentguard watch --budget 2
agentguard watch --session ~/.claude/projects/.../session.jsonl
agentguard watch --sample --once
agentguard watch --json
```

Watch tails the latest active Claude Code session by polling the local JSONL log. It is observe-only: AgentGuard prints a warning, but never kills the process, presses keys, edits files, or blocks tool calls.

Default realtime alerts are intentionally conservative:

- `failed_retry`: the same command/tool fails repeatedly
- `zero_progress_loop`: repeated similar work with no successful write
- `budget`: session cost crosses the watch budget, default `$5`

Use the warning as a human brake: press Esc, ask the agent to summarize the failure, then restart with a smaller next step.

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
- Current releases support Claude Code logs. Codex/Cursor support can be added behind adapters later.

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
- v0.3: optional hooks/brakes after more real-world false-positive calibration

## Help Build The Waste Rulebook

AgentGuard gets better when people contribute real failure patterns. Have a sanitized session where an agent looped, retried, reread files, or dumped huge logs? Open a [bad session issue](https://github.com/wxggzz/agentguard/issues/new?template=bad-session.yml) and include the shape of the failure.

The goal is a community-maintained taxonomy of AI coding agent waste: detectors, prescriptions, docs, and regression fixtures.

## License

MIT
