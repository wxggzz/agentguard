# repeated_read

## Symptom

The agent reads the same file several times even though the file did not change in between. AgentGuard fingerprints the tool result after removing Claude Code line-number prefixes and normalizing whitespace, then only reports repeated reads when the content is effectively identical.

## Why It Wastes Money

Every read puts the same bytes back into the model context. Small files are mostly harmless, but repeated reads of architecture notes, generated files, logs, or long markdown files quietly become a recurring context tax. The agent is paying again to rediscover facts it already had.

## How To Fix It

Capture the stable fact once:

- Put the durable summary in `CLAUDE.md`, `AGENTS.md`, or your project-specific agent instructions.
- For long files, ask the agent to summarize the useful section before continuing.
- Add generated or rarely useful files to `.claudeignore` when they keep being re-read.

The goal is not to forbid reading. The goal is to stop paying repeatedly for unchanged context.
