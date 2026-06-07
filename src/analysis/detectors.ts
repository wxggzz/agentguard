import path from "node:path";
import type { Finding, NormalizedEvent } from "../types.js";
import {
  contentTokens,
  fingerprint,
  marginalCostForEventIds,
  normCmd,
  pairToolSteps,
  stepIsFailure,
  stepKey,
  tokensOf,
  type Step,
  actionSig,
  errorSummary,
  wasteTokensForEventIds
} from "./shared.js";

export interface DetectorConfig {
  repeatedReadMinCount?: number;
  contextBloatMaxTokens?: number;
  failedRetryMinCount?: number;
  zeroProgressMinSteps?: number;
}

export function runDetectors(events: NormalizedEvent[], config: DetectorConfig = {}): Finding[] {
  const steps = pairToolSteps(events);
  return [
    ...detectRepeatedRead(events, steps, config.repeatedReadMinCount ?? 3),
    ...detectContextBloat(events, steps, config.contextBloatMaxTokens ?? 8000),
    ...detectFailedRetry(events, steps, config.failedRetryMinCount ?? 3),
    ...detectZeroProgressLoop(events, steps, config.zeroProgressMinSteps ?? 5)
  ].sort((a, b) => b.wastedCost - a.wastedCost || severityRank(b.severity) - severityRank(a.severity));
}

interface LastRead {
  hash: string;
  sinceWriteClean: boolean;
}

interface ReadGroup {
  path: string;
  firstSeq: number;
  readCount: number;
  redundantSeqs: number[];
  redundantEventIds: string[];
}

function detectRepeatedRead(events: NormalizedEvent[], steps: Step[], minCount: number): Finding[] {
  const lastByPath = new Map<string, LastRead>();
  const groups = new Map<string, ReadGroup>();

  for (const step of steps) {
    if (step.action.kind === "write" && step.action.path) {
      const previous = lastByPath.get(step.action.path);
      if (previous) previous.sinceWriteClean = false;
      continue;
    }

    if (step.action.kind !== "read" || !step.action.path || !step.result?.result?.content) continue;

    const readPath = step.action.path;
    const hash = fingerprint(step.result.result.content);
    const previous = lastByPath.get(readPath);
    const groupKey = readPath;
    let group = groups.get(groupKey);

    if (!previous || previous.hash !== hash || previous.sinceWriteClean === false) {
      group = { path: readPath, firstSeq: step.call.seq, readCount: 1, redundantSeqs: [], redundantEventIds: [] };
      groups.set(groupKey, group);
    } else {
      group ??= { path: readPath, firstSeq: step.call.seq, readCount: 1, redundantSeqs: [], redundantEventIds: [] };
      group.readCount += 1;
      group.redundantSeqs.push(step.call.seq);
      if (step.result) group.redundantEventIds.push(step.result.id);
      groups.set(groupKey, group);
    }

    lastByPath.set(readPath, { hash, sinceWriteClean: true });
  }

  const findings: Finding[] = [];
  for (const group of groups.values()) {
    if (group.readCount < minCount) continue;
    const wastedTokens = wasteTokensForEventIds(events, group.redundantEventIds);
    const wastedCost = marginalCostForEventIds(events, group.redundantEventIds);
    findings.push({
      detector: "repeated_read",
      severity: wastedCost >= 1 ? "critical" : "warn",
      confidence: "high",
      title: `${path.basename(group.path)} was read ${group.readCount} times`,
      evidence: [
        { seq: group.firstSeq, detail: `First read of ${group.path}` },
        ...group.redundantSeqs.map((seq) => ({ seq, detail: "Same content and no intervening write; counted as redundant" }))
      ],
      prescriptionId: "fix-repeated-read",
      wastedTokens,
      wastedCost,
      wastedEventIds: group.redundantEventIds,
      data: {
        path: group.path,
        basename: path.basename(group.path),
        readCount: group.readCount,
        wastedTokens,
        wastedCost: formatMoney(wastedCost)
      }
    });
  }
  return findings;
}

interface BloatGroup {
  groupKey: string;
  toolName: string;
  maxTokens: number;
  totalTokens: number;
  candidates: Array<{ seq: number; tokens: number; eventId?: string }>;
}

function detectContextBloat(events: NormalizedEvent[], steps: Step[], maxTokens: number): Finding[] {
  const groups = new Map<string, BloatGroup>();

  for (const step of steps) {
    if (!step.result) continue;
    if (isBinaryRead(step)) continue;
    const tokens = contentTokens(step.result);
    if (tokens <= maxTokens) continue;
    const groupKey = contextGroupKey(step);
    const group = groups.get(groupKey) ?? {
      groupKey,
      toolName: step.toolName,
      maxTokens: 0,
      totalTokens: 0,
      candidates: []
    };
    group.maxTokens = Math.max(group.maxTokens, tokens);
    group.totalTokens += tokens;
    group.candidates.push({ seq: step.call.seq, tokens, eventId: step.result.id });
    groups.set(groupKey, group);
  }

  return [...groups.values()].filter((group) => group.candidates.length > 1 || group.maxTokens > maxTokens * 2).map((group): Finding => {
    const wastedEventIds = group.candidates.slice(1).flatMap((item) => (item.eventId ? [item.eventId] : []));
    const wastedTokens = wasteTokensForEventIds(events, wastedEventIds);
    const wastedCost = marginalCostForEventIds(events, wastedEventIds);
    const repeatNote = group.candidates.length > 1 ? `, repeated ${group.candidates.length} times` : "";
    return {
      detector: "context_bloat",
      severity: "warn",
      confidence: "high",
      title: `${group.groupKey} produced ${group.maxTokens} tokens${repeatNote}`,
      evidence: group.candidates.map((item) => ({
        seq: item.seq,
        detail: `Single output was about ${item.tokens} tokens, above the ${maxTokens} token threshold`
      })),
      prescriptionId: isTestCommand(group.groupKey) ? "fix-context-bloat-test" : "fix-context-bloat-generic",
      wastedTokens,
      wastedCost,
      wastedEventIds,
      data: {
        groupKey: group.groupKey,
        maxTokens: group.maxTokens,
        count: group.candidates.length,
        repeatNote,
        wastedTokens,
        wastedCost: formatMoney(wastedCost),
        summarizable: true
      }
    };
  });
}

function detectFailedRetry(events: NormalizedEvent[], steps: Step[], minCount: number): Finding[] {
  const findings: Finding[] = [];
  let current: { key: string; steps: Step[] } | undefined;

  const settle = () => {
    if (!current || current.steps.length < minCount) {
      current = undefined;
      return;
    }
    const eventIds = current.steps.flatMap((step) => step.eventIds);
    const wastedTokens = wasteTokensForEventIds(events, eventIds);
    const wastedCost = marginalCostForEventIds(events, eventIds);
    findings.push({
      detector: "failed_retry",
      severity: wastedCost >= 1 ? "critical" : "warn",
      confidence: "high",
      title: `"${current.key}" failed ${current.steps.length} times in a row`,
      evidence: [
        {
          seq: current.steps[0]?.call.seq,
          detail: `Failure span: steps ${current.steps[0]?.call.seq}-${current.steps.at(-1)?.call.seq}`
        },
        { seq: current.steps.at(-1)?.call.seq, detail: `Error summary: ${errorSummary(current.steps.at(-1)!)} ` }
      ],
      prescriptionId: "fix-failed-retry",
      wastedTokens,
      wastedCost,
      wastedEventIds: eventIds,
      data: {
        key: current.key,
        count: current.steps.length,
        thresholdSeq: current.steps[minCount - 1]?.call.seq,
        wastedTokens,
        wastedCost: formatMoney(wastedCost)
      }
    });
    current = undefined;
  };

  for (const step of steps) {
    const failed = stepIsFailure(step);
    const key = stepKey(step);
    if (!failed) {
      settle();
      continue;
    }
    if (current?.key === key) {
      current.steps.push(step);
    } else {
      settle();
      current = { key, steps: [step] };
    }
  }
  settle();

  return findings;
}

function detectZeroProgressLoop(events: NormalizedEvent[], steps: Step[], minSteps: number): Finding[] {
  const findings: Finding[] = [];
  let segment: Step[] = [];

  const flush = () => {
    const interval = bestLoopInterval(segment, minSteps);
    if (interval) {
      const selected = segment.slice(interval.start, interval.end + 1);
      const eventIds = selected.flatMap((step) => step.eventIds);
      const wastedTokens = wasteTokensForEventIds(events, eventIds);
      const wastedCost = marginalCostForEventIds(events, eventIds);
      findings.push({
        detector: "zero_progress_loop",
        severity: "critical",
        confidence: "medium",
        title: `Zero-progress loop from step ${selected[0]?.call.seq} (${interval.dominantAction})`,
        evidence: [
          {
            seq: selected[0]?.call.seq,
            detail: `Steps ${selected[0]?.call.seq}-${selected.at(-1)?.call.seq} had no successful write`
          },
          {
            seq: selected.at(-1)?.call.seq,
            detail: `${interval.dominantAction} appeared ${interval.dominantCount}/${selected.length} times`
          }
        ],
        prescriptionId: "brake-loop",
        wastedTokens,
        wastedCost,
        wastedEventIds: eventIds,
        data: {
          loopStartSeq: selected[0]?.call.seq,
          steps: selected.length,
          dominantAction: interval.dominantAction,
          dominantCount: interval.dominantCount,
          cost: formatMoney(wastedCost),
          wastedTokens,
          wastedCost: formatMoney(wastedCost)
        }
      });
    }
    segment = [];
  };

  for (const step of steps) {
    if (isProgress(step)) {
      flush();
      continue;
    }
    segment.push(step);
  }
  flush();

  return findings;
}

interface LoopInterval {
  start: number;
  end: number;
  dominantAction: string;
  dominantCount: number;
  score: number;
}

function bestLoopInterval(segment: Step[], minSteps: number): LoopInterval | undefined {
  let best: LoopInterval | undefined;
  for (let start = 0; start < segment.length; start += 1) {
    const actionCounts = new Map<string, number>();
    const failCounts = new Map<string, number>();
    for (let end = start; end < segment.length; end += 1) {
      const step = segment[end]!;
      const sig = actionSig(step);
      actionCounts.set(sig, (actionCounts.get(sig) ?? 0) + 1);
      if (stepIsFailure(step)) {
        failCounts.set(sig, (failCounts.get(sig) ?? 0) + 1);
      }
      const length = end - start + 1;
      if (length < minSteps) continue;
      const [dominantAction, dominantCount] = maxEntry(actionCounts);
      const [dominantFailAction, failCount] = maxEntry(failCounts);
      const score = Math.max(dominantCount / length, failCount / length);
      const dominantIsActionable = !dominantAction.startsWith("other:");
      const repeatedFailure = failCount >= 3;
      const repeatedReadRun = dominantAction.startsWith("read:") && dominantCount === length && length >= 8 && uniqueReadPaths(segment.slice(start, end + 1)).size === 1;
      const highSimilarity = repeatedFailure || (!dominantAction.startsWith("read:") && dominantIsActionable && dominantCount / length >= 0.6) || repeatedReadRun;
      if (!highSimilarity) continue;
      if (!best || score > best.score || (score === best.score && length > best.end - best.start + 1)) {
        best = { start, end, dominantAction: repeatedFailure ? dominantFailAction : dominantAction, dominantCount: repeatedFailure ? failCount : dominantCount, score };
      }
    }
  }
  return best;
}

function contextGroupKey(step: Step): string {
  if (step.action.kind === "bash") return normCmd(step.action.command ?? "");
  return `${step.toolName}${step.action.path ? `:${step.action.path}` : ""}`;
}

function isProgress(step: Step): boolean {
  return step.action.kind === "write" && !stepIsFailure(step);
}

function isTestCommand(value: string): boolean {
  return /(test|jest|vitest|pytest|go test|npm (run )?test)/i.test(value);
}

function isBinaryRead(step: Step): boolean {
  if (step.action.kind !== "read" || !step.action.path) return false;
  return /\.(png|jpe?g|gif|webp|avif|svg|ico|pdf|zip|tar|gz|tgz|mp4|mov|webm|mp3|wav|woff2?|ttf|otf)$/i.test(step.action.path);
}

function uniqueReadPaths(steps: Step[]): Set<string> {
  return new Set(steps.filter((step) => step.action.kind === "read").map((step) => step.action.path ?? ""));
}

function maxEntry(map: Map<string, number>): [string, number] {
  let winner: [string, number] = ["", 0];
  for (const entry of map.entries()) {
    if (entry[1] > winner[1]) winner = entry;
  }
  return winner;
}

function severityRank(severity: Finding["severity"]): number {
  if (severity === "critical") return 3;
  if (severity === "warn") return 2;
  return 1;
}

function formatMoney(value: number): string {
  return value.toFixed(2);
}
