# context_bloat

## Symptom

A tool result is too large, or the same command repeatedly produces large output. Common examples are full test logs, build logs, search dumps, and reading a large text file in one shot.

AgentGuard treats a single barely-over-threshold output as a hint, not a death sentence. It reports stronger findings when the large output repeats or is more than twice the configured threshold.

## Why It Wastes Money

Large outputs are expensive twice: they cost tokens immediately, then they remain in context and make later turns more expensive. Re-running the same verbose test command is especially wasteful because most of the repeated log contains no new information.

## How To Fix It

Make noisy tools quiet by default:

- Use a quiet test reporter such as `--reporter=dot`, `--silent`, or a focused failing-test summary.
- Pipe huge logs through `tail`, `grep`, or a small script that extracts the failing section.
- Tell the agent in `CLAUDE.md`: "For test output, keep only the failing test name, assertion diff, stack frame, and command."
- Read large files in slices after narrowing the target with search.

The best fix is usually one line in project instructions or one quieter test command.
