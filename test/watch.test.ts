import test from "node:test";
import assert from "node:assert/strict";
import { createWatchState, evaluateWatch, parseClaudeCodeSession } from "../src/index.js";

test("watch emits realtime loop and retry alerts once", async () => {
  const session = await parseClaudeCodeSession("fixtures/realistic-bad-session.jsonl");
  const state = createWatchState();
  const first = evaluateWatch(session, state);

  assert.deepEqual(
    first.alerts.map((alert) => alert.detector),
    ["failed_retry", "zero_progress_loop"]
  );
  assert.equal(first.alerts[0]?.seq, 13);
  assert.equal(first.alerts[1]?.seq, 9);
  assert.equal(first.alerts[1]?.triggerSeq, 17);
  assert.match(first.alerts[0]?.message ?? "", /Observe-only mode/);
  assert.ok(first.alerts.every((alert) => alert.estimatedWasteUsd > 0));

  const second = evaluateWatch(session, state);
  assert.equal(second.alerts.length, 0);
});

test("watch stays quiet before a realtime threshold is reached", async () => {
  const session = await parseClaudeCodeSession("fixtures/realistic-bad-session.jsonl");
  const prefix = {
    ...session,
    events: session.events.filter((event) => event.seq <= 8)
  };
  const result = evaluateWatch(prefix, createWatchState());

  assert.equal(result.alerts.length, 0);
});

test("watch can alert on a user budget without duplicate budget warnings", async () => {
  const session = await parseClaudeCodeSession("fixtures/realistic-bad-session.jsonl");
  const state = createWatchState();
  const first = evaluateWatch(session, state, { budgetUsd: 0.2 });
  const budget = first.alerts.find((alert) => alert.type === "budget");

  assert.ok(budget);
  assert.match(budget.message, /\$0\.20 watch budget/);

  const second = evaluateWatch(session, state, { budgetUsd: 0.2 });
  assert.equal(second.alerts.some((alert) => alert.type === "budget"), false);
});
