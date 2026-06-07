import type { DigestReport, DigestSource } from "../types.js";

export function renderMarkdownDigest(report: DigestReport): string {
  const lines: string[] = [];
  const window = report.sinceDays == null ? "All sessions" : `Last ${report.sinceDays} days`;
  lines.push("# AgentGuard Digest");
  lines.push("");
  lines.push(
    `${window}: ${report.sessions} sessions, spent $${report.totalCost.toFixed(2)}, estimated waste $${report.totalWaste.toFixed(2)} (${Math.round(report.wastePct * 100)}%)`
  );
  lines.push(`Sorted by \`${report.sortBy}\`; scanned ${report.scannedFiles} files, skipped ${report.skippedFiles}.`);
  lines.push("");
  lines.push("## Repair List");
  lines.push("");

  if (report.sessions === 0) {
    lines.push("No Claude Code sessions found yet. Run Claude Code once, then try `agentguard digest` again.");
  } else if (report.sources.length === 0) {
    lines.push("✅ Healthy: no significant aggregated waste found.");
  } else {
    report.sources.forEach((source, index) => {
      lines.push(renderSourceLine(source, index + 1));
      if (source.prescription) lines.push(`   Fix: ${source.prescription}`);
      if (source.docs) lines.push(`   Docs: \`${source.docs}\``);
      const example = source.examples[0];
      if (example) {
        const project = example.cwd ? ` · ${example.cwd}` : "";
        const step = example.seq == null ? "" : ` · step ${example.seq}`;
        lines.push(`   Example: ${example.sessionId}${project}${step}`);
      }
      lines.push("");
    });
  }

  if (report.errors.length > 0) {
    lines.push("## Read Errors");
    lines.push("");
    for (const error of report.errors) {
      lines.push(`- \`${error.file}\`: ${error.message}`);
    }
  }

  return lines.join("\n");
}

function renderSourceLine(source: DigestSource, index: number): string {
  return `${index}. ${source.title}  $${source.totalWaste.toFixed(2)}  ${source.wastedTokens} tokens  ${source.findingCount} findings / ${source.sessionCount} sessions`;
}
