import type { AnalysisReport, Finding, NormalizedSession, Verdict } from "../types.js";
import { estimateSessionCost, marginalWasteCostOfEvent } from "../pricing.js";
import { tokensOf, wasteTokensOf } from "./shared.js";
import { runDetectors, type DetectorConfig } from "./detectors.js";

export interface BuildReportOptions {
  budgetUsd?: number;
  detectors?: DetectorConfig;
  healthyWasteFloorUsd?: number;
}

export function buildAnalysisReport(session: NormalizedSession, options: BuildReportOptions = {}): AnalysisReport {
  const findings = runDetectors(session.events, options.detectors);
  const wastedEventSet = new Set<string>();
  for (const finding of findings) {
    for (const id of finding.wastedEventIds) wastedEventSet.add(id);
  }

  const totalCost = estimateSessionCost(session.events).estimatedUsd;

  let totalWaste = 0;
  let wastedTokens = 0;
  for (const event of session.events) {
    if (!wastedEventSet.has(event.id)) continue;
    totalWaste += marginalWasteCostOfEvent(event, event.model ?? session.model);
    wastedTokens += wasteTokensOf(event);
  }

  const significantFindings = findings.filter((finding) => finding.wastedCost > 0);
  const hints = findings.filter((finding) => finding.wastedCost <= 0);
  const sortedFindings = significantFindings.sort((a, b) => b.wastedCost - a.wastedCost || severityRank(b.severity) - severityRank(a.severity));
  const sortedHints = hints.sort((a, b) => severityRank(b.severity) - severityRank(a.severity));
  const healthy = totalWaste < (options.healthyWasteFloorUsd ?? 0.05) || sortedFindings.length === 0;
  const cause = healthy ? undefined : sortedFindings[0];
  const verdict = healthy ? undefined : deriveVerdict(sortedFindings, session, totalWaste, options.budgetUsd ?? 1);

  return {
    session,
    totalCost,
    totalWaste,
    wastePct: totalCost > 0 ? totalWaste / totalCost : 0,
    totalTokens: session.events.reduce((sum, event) => sum + tokensOf(event), 0),
    wastedTokens,
    causeOfDeath: cause?.title,
    verdict,
    healthy,
    findings: sortedFindings,
    hints: sortedHints
  };
}

function deriveVerdict(findings: Finding[], session: NormalizedSession, totalWaste: number, budgetUsd: number): Verdict | undefined {
  const candidates: number[] = [];
  for (const finding of findings) {
    if (finding.detector === "zero_progress_loop" && typeof finding.data.loopStartSeq === "number") {
      candidates.push(finding.data.loopStartSeq);
    }
    if (finding.detector === "failed_retry" && typeof finding.data.thresholdSeq === "number") {
      candidates.push(finding.data.thresholdSeq);
    }
  }

  let runningWaste = 0;
  const wastedIds = new Set(findings.flatMap((finding) => finding.wastedEventIds));
  for (const event of session.events) {
    if (!wastedIds.has(event.id)) continue;
    runningWaste += marginalWasteCostOfEvent(event, event.model ?? session.model);
    if (runningWaste >= budgetUsd) {
      candidates.push(event.seq);
      break;
    }
  }

  if (candidates.length === 0) return undefined;
  const seq = Math.min(...candidates);
  return {
    seq,
    estimatedSavingsUsd: totalWaste,
    text: `You should have interrupted at step ${seq}, saving about $${totalWaste.toFixed(2)}.`
  };
}

function severityRank(severity: Finding["severity"]): number {
  if (severity === "critical") return 3;
  if (severity === "warn") return 2;
  return 1;
}
