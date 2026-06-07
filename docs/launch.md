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

I built AgentGuard, a local diagnostics tool for AI coding agent sessions.

The itch: after a Claude Code session, I often knew the final result was expensive, but not why. Did it rerun the same failing test five times? Did it dump a huge log into context? Did it reread the same file? At what point should I have interrupted it?

AgentGuard reads local Claude Code JSONL logs and produces an autopsy-style report:

- total cost
- estimated high-confidence waste
- evidence with step numbers
- the likely cause
- a prescription, ideally a one-line fix for CLAUDE.md or a command

Screenshot: ./assets/agentguard-report.png

This is intentionally not a ccusage replacement. ccusage is great accounting: daily/monthly/session spend, model usage, token totals. AgentGuard sits next to it: diagnostics and prescriptions. I also align the Claude Code cost accounting with ccusage so the headline numbers are reproducible.

v0.1 ships:

- report mode for one session
- digest mode across ~/.claude/projects
- four detectors: repeated reads, context bloat, failed retries, zero-progress loops
- local-only operation: no account, no telemetry, no upload

Install:

  npx agentguard report --latest
  npx agentguard digest --since 30d

I am holding live watch/brake mode for v0.2 because I want more real bad sessions before putting anything in the loop. If you have sanitized examples of agent sessions that burned money or got stuck, I would love issues/fixtures.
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

  npx agentguard report --latest
  npx agentguard digest --since 30d

Screenshot: ./assets/agentguard-report.png

v0.1 is report + digest only. I am intentionally waiting on live watch mode until the detectors are validated on more real "bad" sessions. If you have a sanitized session where Claude Code looped, retried, or burned context, I would love to turn it into a regression fixture.
```
