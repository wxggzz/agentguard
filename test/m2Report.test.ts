import test from "node:test";
import assert from "node:assert/strict";
import { buildAnalysisReport, loadPrescriptions, parseClaudeCodeSession, renderHtmlReport, renderMarkdownReport } from "../src/index.js";

test("M2 golden bad session report hits expected detectors and verdict", async () => {
  const session = await parseClaudeCodeSession("fixtures/bad-session.jsonl");
  const report = buildAnalysisReport(session);

  const detectors = new Set(report.findings.map((finding) => finding.detector));
  assert.ok(detectors.has("repeated_read"));
  assert.ok(detectors.has("context_bloat"));
  assert.ok(detectors.has("failed_retry"));
  assert.ok(detectors.has("zero_progress_loop"));

  assert.equal(report.verdict?.seq, 23);
  assert.match(report.causeOfDeath ?? "", /npm test -- checkout\.test\.ts/);

  const repeatedRead = report.findings.find((finding) => finding.detector === "repeated_read");
  assert.equal(repeatedRead?.data.readCount, 6);

  const contextBloat = report.findings.find((finding) => finding.detector === "context_bloat");
  assert.equal(contextBloat?.data.count, 5);
  assert.equal(contextBloat?.data.maxTokens, 20_000);

  const failedRetry = report.findings.find((finding) => finding.detector === "failed_retry");
  assert.equal(failedRetry?.data.count, 5);
  assert.equal(failedRetry?.data.thresholdSeq, 27);

  const loop = report.findings.find((finding) => finding.detector === "zero_progress_loop");
  assert.equal(loop?.data.loopStartSeq, 23);
  assert.equal(loop?.data.steps, 5);

  const naiveWaste = report.findings.reduce((sum, finding) => sum + finding.wastedCost, 0);
  assert.ok(report.totalWaste < naiveWaste, "totalWaste should use event-id union and avoid double counting");
  assert.ok(report.totalWaste > 1.49 && report.totalWaste < 1.51);
});

test("M2 renderers include evidence and prescriptions", async () => {
  const session = await parseClaudeCodeSession("fixtures/bad-session.jsonl");
  const report = buildAnalysisReport(session);
  const prescriptions = await loadPrescriptions();
  const markdown = renderMarkdownReport(report, prescriptions);
  const html = renderHtmlReport(report, prescriptions);

  assert.match(markdown, /AgentGuard Report/);
  assert.match(markdown, /You should have interrupted at step 23/);
  assert.match(markdown, /Prescription/);
  assert.match(markdown, /CHANGELOG\.md was read 6 times/);

  assert.match(html, /<!doctype html>/);
  assert.match(html, /AgentGuard Report/);
  assert.match(html, /Estimated waste/);
  assert.match(html, /Prescription/);
});
