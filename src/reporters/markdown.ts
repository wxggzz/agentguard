import type { AnalysisReport } from "../types.js";
import type { Prescription } from "../prescriptions.js";
import { renderPrescription } from "../prescriptions.js";

export function renderMarkdownReport(report: AnalysisReport, prescriptions: Prescription[]): string {
  const lines: string[] = [];
  lines.push(`# AgentGuard Report`);
  lines.push("");
  lines.push(`Session: \`${report.session.sessionId}\``);
  if (report.session.cwd) lines.push(`Project: \`${report.session.cwd}\``);
  lines.push(`Source: \`${report.session.source}\``);
  if (report.session.model) lines.push(`Model: \`${report.session.model}\``);
  lines.push("");
  lines.push(`Total cost: **$${report.totalCost.toFixed(2)}**`);
  lines.push(`Estimated waste: **$${report.totalWaste.toFixed(2)}** (${Math.round(report.wastePct * 100)}%)`);
  if (report.healthy) lines.push(`Status: **✅ Healthy: no significant waste found.**`);
  if (report.causeOfDeath) lines.push(`Cause of death: **${report.causeOfDeath}**`);
  if (report.verdict) lines.push(`Verdict: **${report.verdict.text}**`);
  lines.push("");
  lines.push(`## Findings`);
  lines.push("");

  if (report.findings.length === 0) {
    lines.push("No high-confidence waste findings.");
  } else {
    for (const finding of report.findings) {
      lines.push(...renderFinding(finding, prescriptions));
    }
  }

  if (report.hints.length > 0) {
    lines.push("");
    lines.push(`## Hints`);
    lines.push("");
    for (const hint of report.hints) {
      lines.push(...renderFinding(hint, prescriptions));
    }
  }

  return lines.join("\n");
}

function renderFinding(finding: Parameters<typeof renderPrescription>[0], prescriptions: Prescription[]): string[] {
  const prescription = renderPrescription(finding, prescriptions);
  const lines: string[] = [];
  lines.push(`### ${severityLabel(finding.severity)} ${finding.title}`);
  lines.push("");
  lines.push(`- Detector: \`${finding.detector}\``);
  lines.push(`- Confidence: \`${finding.confidence}\``);
  lines.push(`- Estimated waste: $${finding.wastedCost.toFixed(2)} / ${finding.wastedTokens} token`);
  lines.push(`- Evidence:`);
  for (const evidence of finding.evidence) {
    lines.push(`  - ${evidence.seq != null ? `Step ${evidence.seq}: ` : ""}${evidence.detail}`);
  }
  if (prescription) {
    lines.push(`- Prescription: ${prescription.message}`);
    lines.push(`- Docs: \`${prescription.doc}\``);
  }
  lines.push("");
  return lines;
}

function severityLabel(severity: string): string {
  if (severity === "critical") return "🔴";
  if (severity === "warn") return "🟡";
  return "ℹ️";
}
