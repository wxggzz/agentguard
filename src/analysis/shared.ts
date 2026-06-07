import { createHash } from "node:crypto";
import type { NormalizedEvent } from "../types.js";
import { estimateTokens } from "../tokenizer.js";
import { costOfEvent, marginalWasteCostOfEvent } from "../pricing.js";

export interface Step {
  call: NormalizedEvent;
  result?: NormalizedEvent;
  action: NonNullable<NormalizedEvent["action"]>;
  toolName: string;
  callId?: string;
  tokens: number;
  wasteTokens: number;
  eventIds: string[];
}

export function tokensOf(event: NormalizedEvent): number {
  if (event.tokens) {
    return (
      (event.tokens.input ?? 0) +
      (event.tokens.output ?? 0) +
      (event.tokens.cacheRead ?? 0) +
      (event.tokens.cacheCreate ?? 0)
    );
  }
  if (!event.contentTokensEst || event.contentTokensEst < 0) {
    event.contentTokensEst = estimateTokens(event.content ?? event.tool?.input ?? event.result?.content);
  }
  return event.contentTokensEst;
}

export function wasteTokensOf(event: NormalizedEvent): number {
  if (event.kind === "tool_result") {
    return contentTokens(event);
  }
  if (event.role === "assistant" && event.tokens) {
    return (event.tokens.output ?? 0) + (event.tokens.cacheCreate ?? 0);
  }
  if (event.tokens) {
    return (event.tokens.output ?? 0) + (event.tokens.cacheCreate ?? 0);
  }
  return contentTokens(event);
}

export function contentTokens(event: NormalizedEvent): number {
  if (event.kind === "tool_result" && event.tokens?.output) {
    return Math.max(event.contentTokensEst ?? 0, event.tokens.output);
  }
  if (!event.contentTokensEst || event.contentTokensEst < 0) {
    event.contentTokensEst = estimateTokens(event.content ?? event.tool?.input ?? event.result?.content);
  }
  return event.contentTokensEst;
}

export function fingerprint(content: string): string {
  const normalized = normalizeContent(content);
  if (normalized.length < 40) return normalized;
  return createHash("sha256").update(normalized).digest("hex");
}

export function normalizeContent(content: string): string {
  return content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/^\s*\d+\s*→\s?/, ""))
    .join("\n")
    .trim()
    .replace(/\s+/g, " ");
}

export function normCmd(command: string): string {
  return command.trim().replace(/\s+/g, " ");
}

export function pairToolSteps(events: NormalizedEvent[]): Step[] {
  const resultsByCallId = new Map<string, NormalizedEvent[]>();
  const unclaimedResults: NormalizedEvent[] = [];

  for (const event of events) {
    if (event.isSidechain) continue;
    if (event.kind !== "tool_result") continue;
    const callId = event.result?.callId;
    if (callId) {
      const bucket = resultsByCallId.get(callId) ?? [];
      bucket.push(event);
      resultsByCallId.set(callId, bucket);
    } else {
      unclaimedResults.push(event);
    }
  }

  const steps: Step[] = [];
  for (const event of events) {
    if (event.isSidechain) continue;
    if (event.kind !== "tool_call" || !event.action || !event.tool) continue;
    const callId = event.tool.callId;
    const result = callId ? resultsByCallId.get(callId)?.shift() : unclaimedResults.shift();
    const eventIds = [event.id];
    if (result) eventIds.push(result.id);
    steps.push({
      call: event,
      result,
      action: event.action,
      toolName: event.tool.name,
      callId,
      tokens: tokensOf(event) + (result ? tokensOf(result) : 0),
      wasteTokens: wasteTokensOf(event) + (result ? wasteTokensOf(result) : 0),
      eventIds
    });
  }

  return steps.sort((a, b) => a.call.seq - b.call.seq);
}

export function stepIsFailure(step: Step): boolean {
  if (step.result?.result?.isError) return true;
  if (step.action.kind === "bash" && typeof step.result?.result?.exitCode === "number") {
    return step.result.result.exitCode !== 0;
  }
  return false;
}

export function stepKey(step: Step): string {
  if (step.action.kind === "bash") return normCmd(step.action.command ?? "");
  return `${step.toolName}:${step.action.path ?? step.action.query ?? step.action.url ?? ""}`;
}

export function actionSig(step: Step): string {
  if (step.action.kind === "bash") return `bash:${normCmd(step.action.command ?? "")}`;
  if (step.action.kind === "read") return `read:${step.action.path ?? ""}`;
  return `${step.action.kind}:${step.action.path ?? step.action.query ?? step.action.url ?? step.action.rawName ?? step.toolName}`;
}

export function errorSummary(step: Step, max = 200): string {
  const content = step.result?.result?.content ?? "";
  const compact = content.trim().replace(/\s+/g, " ");
  return compact.length > max ? `${compact.slice(0, max)}...` : compact;
}

export function costForEventIds(events: NormalizedEvent[], ids: Iterable<string>): number {
  const eventById = new Map(events.map((event) => [event.id, event]));
  let cost = 0;
  for (const id of ids) {
    const event = eventById.get(id);
    if (event) cost += costOfEvent(event, event.model ?? events.find((item) => item.model)?.model);
  }
  return cost;
}

export function marginalCostForEventIds(events: NormalizedEvent[], ids: Iterable<string>): number {
  const eventById = new Map(events.map((event) => [event.id, event]));
  const model = events.find((item) => item.model)?.model;
  let cost = 0;
  for (const id of ids) {
    const event = eventById.get(id);
    if (event) cost += marginalWasteCostOfEvent(event, event.model ?? model);
  }
  return cost;
}

export function tokensForEventIds(events: NormalizedEvent[], ids: Iterable<string>): number {
  const eventById = new Map(events.map((event) => [event.id, event]));
  let total = 0;
  for (const id of ids) {
    const event = eventById.get(id);
    if (event) total += tokensOf(event);
  }
  return total;
}

export function wasteTokensForEventIds(events: NormalizedEvent[], ids: Iterable<string>): number {
  const eventById = new Map(events.map((event) => [event.id, event]));
  let total = 0;
  for (const id of ids) {
    const event = eventById.get(id);
    if (event) total += wasteTokensOf(event);
  }
  return total;
}
