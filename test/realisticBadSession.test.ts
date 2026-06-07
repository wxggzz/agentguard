import test from "node:test";
import assert from "node:assert/strict";
import { buildAnalysisReport, loadPrescriptions, parseClaudeCodeSession, renderMarkdownReport } from "../src/index.js";

test("realistic bad session catches true waste with marginal accounting", async () => {
  const session = await parseClaudeCodeSession("fixtures/realistic-bad-session.jsonl");
  const report = buildAnalysisReport(session);
  const naiveWaste = report.findings.reduce((sum, finding) => sum + finding.wastedCost, 0);

  assert.deepEqual(
    {
      totalCost: Number(report.totalCost.toFixed(6)),
      totalWaste: Number(report.totalWaste.toFixed(6)),
      wastePct: Number(report.wastePct.toFixed(4)),
      totalTokens: report.totalTokens,
      wastedTokens: report.wastedTokens,
      healthy: report.healthy,
      verdictSeq: report.verdict?.seq,
      causeOfDeath: report.causeOfDeath,
      detectors: report.findings.map((finding) => finding.detector)
    },
    {
      totalCost: 0.21149,
      totalWaste: 0.063219,
      wastePct: 0.2989,
      totalTokens: 279441,
      wastedTokens: 16509,
      healthy: false,
      verdictSeq: 9,
      causeOfDeath: "Zero-progress loop from step 9 (bash:npm test -- payment-status.test.ts)",
      detectors: ["zero_progress_loop", "failed_retry", "repeated_read"]
    }
  );

  assert.ok(report.totalTokens > 250_000, "fixture should include realistic cumulative input/cacheRead volume");
  assert.ok(report.wastedTokens < 20_000, "waste must stay marginal and exclude cumulative input/cacheRead");
  assert.ok(report.totalWaste < naiveWaste, "overlapping loop/retry findings should be de-duplicated by event id");

  const failedRetry = report.findings.find((finding) => finding.detector === "failed_retry");
  assert.equal(failedRetry?.data.count, 5);
  assert.equal(failedRetry?.data.thresholdSeq, 13);

  const repeatedRead = report.findings.find((finding) => finding.detector === "repeated_read");
  assert.equal(repeatedRead?.data.readCount, 4);
  assert.equal(repeatedRead?.wastedTokens, 123);

  const prescriptions = await loadPrescriptions();
  const markdown = renderMarkdownReport(report, prescriptions);
  assert.match(markdown, /You should have interrupted at step 9/);
  assert.match(markdown, /payment-debugging\.md was read 4 times/);
});
