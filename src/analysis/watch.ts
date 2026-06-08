import type { AnalysisReport, Confidence, Finding, FindingEvidence, NormalizedSession, Severity } from "../types.js";
import { buildAnalysisReport, type BuildReportOptions } from "./report.js";

export interface WatchConfig extends BuildReportOptions {
  budgetUsd?: number;
  alertMinWasteUsd?: number;
}

export interface WatchState {
  alertedKeys: Set<string>;
}

export type WatchAlertType = "finding" | "budget";

export interface WatchAlert {
  key: string;
  type: WatchAlertType;
  sessionId: string;
  path: string;
  detector?: string;
  severity: Severity;
  confidence: Confidence;
  title: string;
  message: string;
  seq?: number;
  triggerSeq?: number;
  totalCostUsd: number;
  totalWasteUsd: number;
  estimatedWasteUsd: number;
  evidence: FindingEvidence[];
}

export interface WatchEvaluation {
  report: AnalysisReport;
  alerts: WatchAlert[];
}

const realtimeDetectors = new Set(["failed_retry", "zero_progress_loop"]);

export function createWatchState(): WatchState {
  return { alertedKeys: new Set() };
}

export function evaluateWatch(session: NormalizedSession, state: WatchState = createWatchState(), config: WatchConfig = {}): WatchEvaluation {
  const budgetUsd = config.budgetUsd ?? 5;
  const report = buildAnalysisReport(session, { ...config, budgetUsd });
  const alerts: WatchAlert[] = [];

  if (budgetUsd > 0 && report.totalCost >= budgetUsd) {
    const key = `budget:${budgetUsd}`;
    if (!state.alertedKeys.has(key)) {
      state.alertedKeys.add(key);
      alerts.push({
        key,
        type: "budget",
        sessionId: session.sessionId,
        path: session.path,
        severity: "warn",
        confidence: "high",
        title: `Session cost reached $${report.totalCost.toFixed(2)}`,
        message: `Session cost is above the $${budgetUsd.toFixed(2)} watch budget. Observe-only mode: consider interrupting if the agent is no longer making progress.`,
        seq: session.events.at(-1)?.seq,
        triggerSeq: session.events.at(-1)?.seq,
        totalCostUsd: report.totalCost,
        totalWasteUsd: report.totalWaste,
        estimatedWasteUsd: Math.max(0, report.totalCost - budgetUsd),
        evidence: [{ seq: session.events.at(-1)?.seq, detail: `Cost $${report.totalCost.toFixed(2)} crossed budget $${budgetUsd.toFixed(2)}` }]
      });
    }
  }

  for (const finding of report.findings) {
    if (!realtimeDetectors.has(finding.detector)) continue;
    if (finding.wastedCost < (config.alertMinWasteUsd ?? 0)) continue;
    const key = alertKey(finding);
    if (state.alertedKeys.has(key)) continue;
    state.alertedKeys.add(key);
    alerts.push(findingAlert(session, report, finding, key));
  }

  return { report, alerts: alerts.sort((a, b) => (a.triggerSeq ?? a.seq ?? 0) - (b.triggerSeq ?? b.seq ?? 0)) };
}

function findingAlert(session: NormalizedSession, report: AnalysisReport, finding: Finding, key: string): WatchAlert {
  const seq = interruptSeq(finding);
  const triggerSeq = triggerSeqFor(finding) ?? seq;
  return {
    key,
    type: "finding",
    sessionId: session.sessionId,
    path: session.path,
    detector: finding.detector,
    severity: finding.severity,
    confidence: finding.confidence,
    title: finding.title,
    message: realtimeMessage(finding),
    seq,
    triggerSeq,
    totalCostUsd: report.totalCost,
    totalWasteUsd: report.totalWaste,
    estimatedWasteUsd: finding.wastedCost,
    evidence: finding.evidence
  };
}

function alertKey(finding: Finding): string {
  const stableSeq = interruptSeq(finding) ?? latestEvidenceSeq(finding) ?? "";
  const stableSubject =
    stringData(finding, "key") ??
    stringData(finding, "dominantAction") ??
    finding.title;
  return `${finding.detector}:${stableSeq}:${stableSubject}`;
}

function interruptSeq(finding: Finding): number | undefined {
  if (finding.detector === "failed_retry" && typeof finding.data.thresholdSeq === "number") return finding.data.thresholdSeq;
  if (finding.detector === "zero_progress_loop" && typeof finding.data.loopStartSeq === "number") return finding.data.loopStartSeq;
  return latestEvidenceSeq(finding);
}

function triggerSeqFor(finding: Finding): number | undefined {
  if (finding.detector === "failed_retry" && typeof finding.data.thresholdSeq === "number") return finding.data.thresholdSeq;
  return latestEvidenceSeq(finding);
}

function latestEvidenceSeq(finding: Finding): number | undefined {
  const seqs = finding.evidence.map((item) => item.seq).filter((seq): seq is number => typeof seq === "number");
  return seqs.length > 0 ? Math.max(...seqs) : undefined;
}

function realtimeMessage(finding: Finding): string {
  if (finding.detector === "failed_retry") {
    const key = stringData(finding, "key") ?? "the same command";
    const count = numberData(finding, "count") ?? 0;
    return `${key} has failed ${count} times in a row. Observe-only mode: interrupt and ask the agent to summarize the failure before retrying.`;
  }

  if (finding.detector === "zero_progress_loop") {
    const action = stringData(finding, "dominantAction") ?? "similar actions";
    const steps = numberData(finding, "steps") ?? 0;
    const cost = stringData(finding, "cost") ?? finding.wastedCost.toFixed(2);
    return `The agent spent ${steps} steps with no successful write while repeating ${action}, burning about $${cost}. Observe-only mode: consider pressing Esc and restarting with a smaller instruction.`;
  }

  return finding.title;
}

function stringData(finding: Finding, key: string): string | undefined {
  const value = finding.data[key];
  return typeof value === "string" ? value : undefined;
}

function numberData(finding: Finding, key: string): number | undefined {
  const value = finding.data[key];
  return typeof value === "number" ? value : undefined;
}
