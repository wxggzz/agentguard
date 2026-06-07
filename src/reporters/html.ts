import type { AnalysisReport } from "../types.js";
import type { Prescription } from "../prescriptions.js";
import { renderPrescription } from "../prescriptions.js";

export function renderHtmlReport(report: AnalysisReport, prescriptions: Prescription[]): string {
  const findingCards = renderFindingCards(report.findings, prescriptions);
  const hintCards = renderFindingCards(report.hints, prescriptions);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AgentGuard Report</title>
  <style>
    :root { color-scheme: light; font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    body { margin: 0; background: #f6f7f9; color: #15181e; }
    main { max-width: 1080px; margin: 0 auto; padding: 40px 24px 64px; }
    header { background: #ffffff; border: 1px solid #dfe3ea; border-radius: 8px; padding: 28px; box-shadow: 0 12px 28px rgba(24, 35, 51, 0.08); }
    h1 { margin: 0 0 12px; font-size: 34px; letter-spacing: 0; }
    .sub { color: #5f6877; margin: 0 0 24px; }
    .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 24px 0; }
    .metric { border: 1px solid #e4e8ef; border-radius: 8px; padding: 16px; background: #fbfcfe; }
    .metric span { display: block; font-size: 12px; color: #687386; margin-bottom: 8px; text-transform: uppercase; }
    .metric strong { font-size: 26px; }
    .verdict { border-left: 4px solid #cf2f2f; background: #fff5f5; padding: 14px 16px; border-radius: 4px; margin-top: 18px; }
    .healthy { border-left: 4px solid #2e8f50; background: #f2fbf5; padding: 14px 16px; border-radius: 4px; margin-top: 18px; }
    .finding { background: #fff; border: 1px solid #dfe3ea; border-radius: 8px; padding: 22px; margin-top: 18px; }
    .finding-head { display: grid; grid-template-columns: auto 1fr auto; gap: 12px; align-items: center; }
    .finding h2 { margin: 0; font-size: 20px; }
    .section-title { margin: 34px 0 0; font-size: 22px; }
    .badge { border-radius: 999px; padding: 5px 9px; font-size: 12px; background: #eef1f6; color: #3a4250; }
    .critical .badge { background: #ffe1e1; color: #991f1f; }
    .warn .badge { background: #fff2cc; color: #7a5400; }
    .waste { font-weight: 700; color: #991f1f; white-space: nowrap; }
    .meta { color: #687386; font-size: 14px; margin-top: 10px; }
    li { margin: 8px 0; }
    .prescription { background: #f3f8f3; border: 1px solid #d7ead7; border-radius: 8px; padding: 14px; margin-top: 14px; }
    .prescription p { margin: 8px 0; }
    code { background: #eef1f6; border-radius: 4px; padding: 2px 5px; }
    @media (max-width: 760px) { .metrics { grid-template-columns: 1fr 1fr; } .finding-head { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>AgentGuard Report</h1>
      <p class="sub">${escapeHtml(report.session.cwd ?? report.session.sessionId)} · ${escapeHtml(report.session.source)}${report.session.model ? ` · ${escapeHtml(report.session.model)}` : ""}</p>
      <div class="metrics">
        <div class="metric"><span>Total cost</span><strong>$${report.totalCost.toFixed(2)}</strong></div>
        <div class="metric"><span>Estimated waste</span><strong>$${report.totalWaste.toFixed(2)}</strong></div>
        <div class="metric"><span>Waste rate</span><strong>${Math.round(report.wastePct * 100)}%</strong></div>
        <div class="metric"><span>Findings</span><strong>${report.findings.length}</strong></div>
      </div>
      ${report.healthy ? `<div class="healthy">✅ Healthy: no significant waste found.</div>` : ""}
      ${report.causeOfDeath ? `<p><b>Cause of death:</b> ${escapeHtml(report.causeOfDeath)}</p>` : ""}
      ${report.verdict ? `<div class="verdict">${escapeHtml(report.verdict.text)}</div>` : ""}
    </header>
    ${findingCards || "<p>No high-confidence waste findings.</p>"}
    ${hintCards ? `<h2 class="section-title">Hints</h2>${hintCards}` : ""}
  </main>
</body>
</html>`;
}

function renderFindingCards(findings: AnalysisReport["findings"], prescriptions: Prescription[]): string {
  return findings
    .map((finding) => {
      const prescription = renderPrescription(finding, prescriptions);
      return `<section class="finding ${escapeHtml(finding.severity)}">
        <div class="finding-head">
          <span class="badge">${escapeHtml(finding.severity)}</span>
          <h2>${escapeHtml(finding.title)}</h2>
          <div class="waste">$${finding.wastedCost.toFixed(2)} / ${finding.wastedTokens} tok</div>
        </div>
        <div class="meta">Detector: <code>${escapeHtml(finding.detector)}</code> · Confidence: <code>${escapeHtml(finding.confidence)}</code></div>
        <ul>${finding.evidence.map((item) => `<li>${item.seq != null ? `<b>Step ${item.seq}</b>: ` : ""}${escapeHtml(item.detail)}</li>`).join("")}</ul>
        ${
          prescription
            ? `<div class="prescription"><b>Prescription</b><p>${escapeHtml(prescription.message)}</p><code>${escapeHtml(prescription.doc)}</code></div>`
            : ""
        }
      </section>`;
    })
    .join("\n");
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
