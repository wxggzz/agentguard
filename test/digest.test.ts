import test from "node:test";
import assert from "node:assert/strict";
import { buildDigestFromFiles, loadPrescriptions, renderMarkdownDigest } from "../src/index.js";

const DIGEST_FIXTURES = [
  "fixtures/digest-sessions/retry-bloat.jsonl",
  "fixtures/digest-sessions/repeated-read.jsonl"
];

test("M4 digest aggregates waste sources across sessions", async () => {
  const prescriptions = await loadPrescriptions();
  const digest = await buildDigestFromFiles(DIGEST_FIXTURES, {
    prescriptions,
    now: new Date("2026-06-06T00:00:00.000Z")
  });

  assert.equal(digest.sessions, 2);
  assert.equal(digest.scannedFiles, 2);
  assert.equal(digest.errors.length, 0);
  assert.ok(digest.totalWaste > 0.72 && digest.totalWaste < 0.721);
  assert.deepEqual(
    digest.sources.map((source) => source.key),
    [
      "context_bloat:npm test -- payment.test.ts",
      "failed_retry:npm test -- payment.test.ts",
      "repeated_read:docs/architecture.md"
    ]
  );
  assert.equal(digest.sources[0]?.wastedTokens, 24_000);
  assert.equal(digest.sources[0]?.prescription?.includes("quiet reporter"), true);

  const markdown = renderMarkdownDigest(digest);
  assert.equal(
    markdown,
    `# AgentGuard Digest

All sessions: 2 sessions, spent $0.78, estimated waste $0.72 (92%)
Sorted by \`waste\`; scanned 2 files, skipped 0.

## Repair List

1. Large output not summarized: npm test -- payment.test.ts  $0.36  24000 tokens  1 findings / 1 sessions
   Fix: The test command \`npm test -- payment.test.ts\` produced 12000 tokens and repeated 3 times. Configure a quiet reporter such as --reporter=dot / --silent, or tell the agent in CLAUDE.md to keep only failing-test summaries.
   Docs: \`docs/findings/context-bloat.md\`
   Example: digest-retry-bloat · /repo-a · step 1

2. Failed retry loop: npm test -- payment.test.ts  $0.18  12033 tokens  1 findings / 1 sessions
   Fix: \`npm test -- payment.test.ts\` failed 3 times in a row. Stop the agent, summarize the error, check prerequisites, and add the command's preconditions to CLAUDE.md if this repeats.
   Docs: \`docs/findings/failed-retry.md\`
   Example: digest-retry-bloat · /repo-a · step 1

3. Repeated read: architecture.md  $0.18  12000 tokens  1 findings / 1 sessions
   Fix: architecture.md was read into context 4 times, wasting about 12000 tokens / $0.18. Move the stable facts into CLAUDE.md, or summarize the long file before continuing.
   Docs: \`docs/findings/repeated-read.md\`
   Example: digest-repeated-read · /repo-b · step 1
`
  );
});

test("M4 digest supports since filtering and alternate sorting", async () => {
  const prescriptions = await loadPrescriptions();
  const digest = await buildDigestFromFiles(DIGEST_FIXTURES, {
    prescriptions,
    sinceDays: 1,
    by: "count",
    now: new Date("2026-06-06T00:00:00.000Z")
  });

  assert.equal(digest.sessions, 2);
  assert.equal(digest.sortBy, "count");
  assert.equal(digest.sinceDays, 1);
});
