# Launch Drafts

Use the demo screenshot from `assets/agentguard-report.png`.

## Show HN

Title:

```text
Show HN: AgentGuard finds AI coding agent waste and one-line fixes
```

Body:

```text
Hi HN,

I built AgentGuard, a local diagnostics tool for Claude Code sessions.

The itch: after a Claude Code session, I often knew the final result was expensive, but not why. Did it rerun the same failing test five times? Did it dump a huge log into context? Did it reread the same file? At what point should I have interrupted it?

AgentGuard reads local Claude Code JSONL logs and produces an autopsy-style report:

- total cost
- estimated high-confidence waste
- evidence with step numbers
- the likely cause
- a prescription, ideally a one-line fix for CLAUDE.md or a command

Screenshot: ./assets/agentguard-report.png

This is intentionally not a ccusage replacement. ccusage is great accounting: daily/monthly/session spend, model usage, token totals. AgentGuard sits next to it: diagnostics and prescriptions. I also align the Claude Code cost accounting with ccusage so the headline numbers are reproducible.

v0.2 ships:

- report mode for one session
- digest mode across ~/.claude/projects
- observe-only watch mode for active sessions
- four detectors: repeated reads, context bloat, failed retries, zero-progress loops
- local-only operation: no account, no telemetry, no upload

Install:

  npx agentguard report --sample
  npx agentguard report --latest
  npx agentguard digest --since 30d
  npx agentguard watch

If you do not have a bad session handy, `report --sample` renders the bundled sanitized 30%-waste fixture shown in the screenshot.

Watch mode is observe-only: it warns on repeated failures, zero-progress loops, and budget crossings, but never kills or blocks the agent. I am still holding real hooks/brakes until there are more real bad sessions. If you have sanitized examples of agent sessions that burned money or got stuck, I would love bad-session issues or fixtures.

Claude Code is supported today. Codex/Cursor adapters are planned, but I do not want to claim support until their local session formats are handled properly.
```

## Reddit: r/ClaudeAI / r/ClaudeCode

Title:

```text
I built AgentGuard: local autopsy reports for expensive Claude Code sessions
```

Post:

```text
I built a small open-source CLI called AgentGuard for Claude Code sessions.

It is for the moment after a run where you think: "That worked, but why did it cost so much?" or "It got stuck and I should have interrupted earlier."

AgentGuard reads your local ~/.claude/projects JSONL logs and reports:

- where the session wasted tokens/time
- evidence by step number
- whether it repeated the same failing command
- whether it dumped huge output into context
- whether it reread unchanged files
- a concrete prescription, usually a one-line CLAUDE.md or command fix

It is local-only: no upload, no telemetry, no account.

It is also not trying to replace ccusage. ccusage tells you what you spent. AgentGuard tries to tell you why it was wasted and what to change.

Try:

  npx agentguard report --sample
  npx agentguard report --latest
  npx agentguard digest --since 30d
  npx agentguard watch

Screenshot: ./assets/agentguard-report.png

If you do not have a bad session handy, `report --sample` renders the bundled sanitized 30%-waste fixture shown in the screenshot.

v0.2 adds observe-only watch mode. It warns, but it does not hook or interrupt Claude Code. I am intentionally waiting on real brakes until the detectors are validated on more real "bad" sessions. If you have a sanitized session where Claude Code looped, retried, or burned context, I would love to turn it into a regression fixture.

Claude Code is supported today. Codex/Cursor support is planned, but not implemented yet.
```
