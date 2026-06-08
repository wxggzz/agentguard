# zero_progress_loop

## Symptom

The agent performs several tool steps without a successful write, while the actions are highly similar or the same failure repeats. In practice this often looks like a loop of the same failing test, the same command, or the same unproductive action.

AgentGuard deliberately requires both conditions: no successful write and high similarity. Diverse early exploration should not trigger this finding.

## Why It Wastes Money

This is the point where a human would usually interrupt. The session is still consuming tokens, but it is no longer gathering meaningfully new evidence or changing code. In a long context window, the cost of each additional loop can be much higher than the visible output suggests.

## How To Fix It

Break the loop explicitly:

- Stop the agent and ask for a one-paragraph diagnosis before any more tool calls.
- Replace "try again" with a smaller command or a different source of evidence.
- Ask for the smallest next edit and the exact verification command.
- If the loop came from repeated failures, fix the prerequisite or test harness before re-running.

This is the main signal behind AgentGuard watch mode. In realtime, AgentGuard only warns; it does not kill or block the agent.
