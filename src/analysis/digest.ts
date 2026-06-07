import { stat } from "node:fs/promises";
import type { DigestReport, DigestSortKey, DigestSource, Finding, NormalizedSession } from "../types.js";
import type { Prescription } from "../prescriptions.js";
import { renderPrescription } from "../prescriptions.js";
import { parseClaudeCodeSession } from "../adapters/claudeCode.js";
import { buildAnalysisReport } from "./report.js";
import { marginalCostForEventIds, wasteTokensForEventIds } from "./shared.js";

export interface BuildDigestOptions {
  sinceDays?: number;
  by?: DigestSortKey;
  now?: Date;
  prescriptions?: Prescription[];
}

interface SourceAccumulator {
  key: string;
  detector: string;
  title: string;
  totalWaste: number;
  wastedTokens: number;
  findingCount: number;
  sessions: Set<string>;
  affectedCostBySession: Map<string, number>;
  prescription?: string;
  docs?: string;
  examples: DigestSource["examples"];
}

const SOURCE_PRIORITY: Record<string, number> = {
  context_bloat: 0,
  repeated_read: 1,
  failed_retry: 2,
  zero_progress_loop: 3
};

export async function buildDigestFromFiles(files: string[], options: BuildDigestOptions = {}): Promise<DigestReport> {
  const now = options.now ?? new Date();
  const sortBy = options.by ?? "waste";
  const cutoffMs = options.sinceDays == null ? undefined : now.getTime() - options.sinceDays * 24 * 60 * 60 * 1000;
  const sources = new Map<string, SourceAccumulator>();
  const errors: DigestReport["errors"] = [];
  let skippedFiles = 0;
  let sessions = 0;
  let totalCost = 0;
  let totalWaste = 0;

  for (const file of files) {
    let session: NormalizedSession;
    let fallbackTimeMs: number | undefined;
    try {
      fallbackTimeMs = (await stat(file)).mtimeMs;
      session = await parseClaudeCodeSession(file);
    } catch (error) {
      errors.push({ file, message: error instanceof Error ? error.message : String(error) });
      continue;
    }

    if (session.events.length === 0) {
      skippedFiles += 1;
      continue;
    }

    const sessionTimeMs = latestEventTimeMs(session) ?? fallbackTimeMs;
    if (cutoffMs != null && sessionTimeMs != null && sessionTimeMs < cutoffMs) {
      skippedFiles += 1;
      continue;
    }

    const report = buildAnalysisReport(session);
    sessions += 1;
    totalCost += report.totalCost;
    totalWaste += report.totalWaste;

    const assignedEventIds = new Set<string>();
    const orderedFindings = [...report.findings].sort((a, b) => priorityOf(a) - priorityOf(b) || b.wastedCost - a.wastedCost);

    for (const finding of orderedFindings) {
      const allocatedIds = finding.wastedEventIds.filter((id) => !assignedEventIds.has(id));
      if (allocatedIds.length === 0) continue;
      const allocatedCost = marginalCostForEventIds(session.events, allocatedIds);
      const allocatedTokens = wasteTokensForEventIds(session.events, allocatedIds);
      if (allocatedCost <= 0 && allocatedTokens <= 0) continue;
      for (const id of allocatedIds) assignedEventIds.add(id);

      const key = sourceKey(finding);
      const existing = sources.get(key);
      const accumulator =
        existing ??
        ({
          key,
          detector: finding.detector,
          title: sourceTitle(finding),
          totalWaste: 0,
          wastedTokens: 0,
          findingCount: 0,
          sessions: new Set<string>(),
          affectedCostBySession: new Map<string, number>(),
          examples: []
        } satisfies SourceAccumulator);

      accumulator.totalWaste += allocatedCost;
      accumulator.wastedTokens += allocatedTokens;
      accumulator.findingCount += 1;
      accumulator.sessions.add(session.sessionId);
      accumulator.affectedCostBySession.set(session.sessionId, report.totalCost);
      if (accumulator.examples.length < 3) {
        accumulator.examples.push({
          sessionId: session.sessionId,
          cwd: session.cwd,
          seq: finding.evidence[0]?.seq,
          title: finding.title
        });
      }

      if (!accumulator.prescription && options.prescriptions) {
        const prescription = renderPrescription(finding, options.prescriptions);
        accumulator.prescription = prescription?.message;
        accumulator.docs = prescription?.doc;
      }

      sources.set(key, accumulator);
    }
  }

  const sortedSources = [...sources.values()].map(toDigestSource).sort((a, b) => compareSources(a, b, sortBy));

  return {
    generatedAt: now.toISOString(),
    sinceDays: options.sinceDays,
    scannedFiles: files.length,
    skippedFiles,
    sessions,
    totalCost,
    totalWaste,
    wastePct: totalCost > 0 ? totalWaste / totalCost : 0,
    sortBy,
    sources: sortedSources,
    errors
  };
}

function latestEventTimeMs(session: NormalizedSession): number | undefined {
  let latest: number | undefined;
  for (const event of session.events) {
    if (!event.ts) continue;
    const time = Date.parse(event.ts);
    if (Number.isNaN(time)) continue;
    latest = latest == null ? time : Math.max(latest, time);
  }
  return latest;
}

function priorityOf(finding: Finding): number {
  return SOURCE_PRIORITY[finding.detector] ?? 99;
}

function sourceKey(finding: Finding): string {
  const detail =
    stringData(finding, "groupKey") ??
    stringData(finding, "path") ??
    stringData(finding, "key") ??
    stringData(finding, "dominantAction") ??
    finding.prescriptionId ??
    finding.title;
  return `${finding.detector}:${detail}`;
}

function sourceTitle(finding: Finding): string {
  if (finding.detector === "context_bloat") return `Large output not summarized: ${stringData(finding, "groupKey") ?? finding.title}`;
  if (finding.detector === "repeated_read") return `Repeated read: ${stringData(finding, "basename") ?? stringData(finding, "path") ?? finding.title}`;
  if (finding.detector === "failed_retry") return `Failed retry loop: ${stringData(finding, "key") ?? finding.title}`;
  if (finding.detector === "zero_progress_loop") return `Zero-progress loop: ${stringData(finding, "dominantAction") ?? finding.title}`;
  return finding.title;
}

function stringData(finding: Finding, key: string): string | undefined {
  const value = finding.data[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

function toDigestSource(accumulator: SourceAccumulator): DigestSource {
  const affectedCost = [...accumulator.affectedCostBySession.values()].reduce((sum, value) => sum + value, 0);
  return {
    key: accumulator.key,
    detector: accumulator.detector,
    title: accumulator.title,
    totalWaste: accumulator.totalWaste,
    wastedTokens: accumulator.wastedTokens,
    findingCount: accumulator.findingCount,
    sessionCount: accumulator.sessions.size,
    affectedCost,
    prescription: accumulator.prescription,
    docs: accumulator.docs,
    examples: accumulator.examples
  };
}

function compareSources(a: DigestSource, b: DigestSource, sortBy: DigestSortKey): number {
  if (sortBy === "cost") return b.affectedCost - a.affectedCost || b.totalWaste - a.totalWaste || b.findingCount - a.findingCount;
  if (sortBy === "count") return b.findingCount - a.findingCount || b.totalWaste - a.totalWaste || b.affectedCost - a.affectedCost;
  return b.totalWaste - a.totalWaste || b.findingCount - a.findingCount || b.affectedCost - a.affectedCost;
}
