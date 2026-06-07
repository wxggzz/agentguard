import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { estimateSessionCost, parseClaudeCodeSession } from "../src/index.js";

test("parseClaudeCodeSession normalizes prompt, tool call, and tool result", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "agentguard-"));
  const file = path.join(dir, "session.jsonl");
  await writeFile(
    file,
    [
      JSON.stringify({
        type: "user",
        uuid: "u1",
        timestamp: "2026-06-05T00:00:00.000Z",
        sessionId: "s1",
        cwd: "/repo",
        message: { role: "user", content: "Fix checkout test" }
      }),
      JSON.stringify({
        type: "assistant",
        uuid: "a1",
        parentUuid: "u1",
        timestamp: "2026-06-05T00:00:01.000Z",
        sessionId: "s1",
        cwd: "/repo",
        model: "claude-sonnet-4",
        message: {
          role: "assistant",
          usage: {
            input_tokens: 1000,
            output_tokens: 100,
            cache_creation_input_tokens: 50,
            cache_read_input_tokens: 200
          },
          content: [
            { type: "text", text: "I'll inspect the test." },
            { type: "tool_use", id: "tool-1", name: "Read", input: { file_path: "tests/checkout.test.ts" } }
          ]
        }
      }),
      JSON.stringify({
        type: "user",
        uuid: "u2",
        parentUuid: "a1",
        timestamp: "2026-06-05T00:00:02.000Z",
        sessionId: "s1",
        cwd: "/repo",
        message: {
          role: "user",
          content: [{ type: "tool_result", tool_use_id: "tool-1", content: "expect(total).toBe(42)", is_error: false }]
        }
      })
    ].join("\n")
  );

  const session = await parseClaudeCodeSession(file);
  assert.equal(session.sessionId, "s1");
  assert.equal(session.events.length, 4);
  assert.equal(session.events[0]?.kind, "prompt");
  assert.equal(session.events[2]?.kind, "tool_call");
  assert.equal(session.events[2]?.action?.kind, "read");
  assert.equal(session.events[2]?.action?.path, "tests/checkout.test.ts");
  assert.equal(session.events[3]?.kind, "tool_result");
  assert.equal(session.events[3]?.result?.callId, "tool-1");

  const cost = estimateSessionCost(session.events);
  assert.equal(cost.model, "sonnet");
  assert.equal(cost.inputTokens, 1000);
  assert.equal(cost.outputTokens, 100);
  assert.ok(cost.estimatedUsd > 0);
});
