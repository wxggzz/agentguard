# failed_retry

## Symptom

The same command or tool key fails three or more times in a row. A later success clears the cluster; AgentGuard only reports uninterrupted failure streaks.

## Why It Wastes Money

Repeated failure without a new hypothesis is usually not debugging. It is the agent burning turns on the same evidence. The model often keeps re-running the command because it has not stopped to summarize the error, inspect the prerequisite, or change the reproduction.

## How To Fix It

Force a pause before the next retry:

- Ask the agent to summarize the exact error and the last attempted fix.
- Narrow the command to the smallest reproduction.
- Check missing prerequisites: env vars, database state, generated files, mocks, ports, or dependency install steps.
- Add the prerequisite to `CLAUDE.md` if the same command fails across sessions.

In watch mode, this finding becomes a natural human brake: after repeated identical failure, AgentGuard warns so you can stop and force a new hypothesis before another retry.
