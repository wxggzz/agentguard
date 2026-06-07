# AgentGuard Report

Session: `realistic-bad-session`
Project: `/repo-realistic`
Source: `claude-code`
Model: `claude-sonnet-4`

Total cost: **$0.21**
Estimated waste: **$0.06** (30%)
Cause of death: **Zero-progress loop from step 9 (bash:npm test -- payment-status.test.ts)**
Verdict: **You should have interrupted at step 9, saving about $0.06.**

## Findings

### 🔴 Zero-progress loop from step 9 (bash:npm test -- payment-status.test.ts)

- Detector: `zero_progress_loop`
- Confidence: `medium`
- Estimated waste: $0.06 / 16386 token
- Evidence:
  - Step 9: Steps 9-17 had no successful write
  - Step 17: bash:npm test -- payment-status.test.ts appeared 5/5 times
- Prescription: The agent spent 5 steps with no progress (bash:npm test -- payment-status.test.ts), burning about $0.06. Interrupt and restart with a smaller step or a more specific instruction.
- Docs: `docs/findings/zero-progress-loop.md`

### 🟡 "npm test -- payment-status.test.ts" failed 5 times in a row

- Detector: `failed_retry`
- Confidence: `high`
- Estimated waste: $0.06 / 16386 token
- Evidence:
  - Step 9: Failure span: steps 9-17
  - Step 17: Error summary: FAIL tests/payment-status.test.ts marks settled invoices as paid Expected: "paid" Received: "pending" stdout | payment debug invoice.paymentIntent is undefined in legacy fixtures Exit code: 1 
- Prescription: `npm test -- payment-status.test.ts` failed 5 times in a row. Stop the agent, summarize the error, check prerequisites, and add the command's preconditions to CLAUDE.md if this repeats.
- Docs: `docs/findings/failed-retry.md`

### 🟡 payment-debugging.md was read 4 times

- Detector: `repeated_read`
- Confidence: `high`
- Estimated waste: $0.00 / 123 token
- Evidence:
  - Step 19: First read of docs/payment-debugging.md
  - Step 21: Same content and no intervening write; counted as redundant
  - Step 23: Same content and no intervening write; counted as redundant
  - Step 25: Same content and no intervening write; counted as redundant
- Prescription: payment-debugging.md was read into context 4 times, wasting about 123 tokens / $0.00. Move the stable facts into CLAUDE.md, or summarize the long file before continuing.
- Docs: `docs/findings/repeated-read.md`
