import type { CostBreakdown, NormalizedEvent, TokenUsage } from "./types.js";

export interface ModelPrice {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreate: number;
}

export const DEFAULT_PRICES_PER_MILLION: Record<string, ModelPrice> = {
  opus: { input: 5, output: 25, cacheRead: 0.5, cacheCreate: 6.25 },
  sonnet: { input: 3, output: 15, cacheRead: 0.3, cacheCreate: 3.75 },
  haiku: { input: 0.25, output: 1.25, cacheRead: 0.03, cacheCreate: 0.3 },
  unknown: { input: 0, output: 0, cacheRead: 0, cacheCreate: 0 }
};

export function normalizeModelName(model?: string): string {
  const value = (model ?? "").toLowerCase();
  if (value.includes("opus")) return "opus";
  if (value.includes("sonnet")) return "sonnet";
  if (value.includes("haiku")) return "haiku";
  return "unknown";
}

export function estimateSessionCost(events: NormalizedEvent[]): CostBreakdown {
  const model = normalizeModelName(events.find((event) => event.model)?.model);
  const usage = sumTokenUsage(events);
  const price = DEFAULT_PRICES_PER_MILLION[model] ?? DEFAULT_PRICES_PER_MILLION.unknown;
  const estimatedUsd =
    (usage.inputTokens * price.input +
      usage.outputTokens * price.output +
      usage.cacheReadTokens * price.cacheRead +
      usage.cacheCreateTokens * price.cacheCreate) /
    1_000_000;

  return {
    ...usage,
    estimatedUsd,
    model
  };
}

export function costOfEvent(event: NormalizedEvent, modelName?: string): number {
  const model = normalizeModelName(event.model ?? modelName);
  const price = DEFAULT_PRICES_PER_MILLION[model] ?? DEFAULT_PRICES_PER_MILLION.unknown;
  if (event.tokens) {
    return (
      ((event.tokens.input ?? 0) * price.input +
        (event.tokens.output ?? 0) * price.output +
        (event.tokens.cacheRead ?? 0) * price.cacheRead +
        (event.tokens.cacheCreate ?? 0) * price.cacheCreate) /
      1_000_000
    );
  }
  return ((event.contentTokensEst ?? 0) * price.input) / 1_000_000;
}

export function costOfTokens(tokens: number, modelName?: string): number {
  const model = normalizeModelName(modelName);
  const price = DEFAULT_PRICES_PER_MILLION[model] ?? DEFAULT_PRICES_PER_MILLION.unknown;
  return (tokens * price.input) / 1_000_000;
}

export function marginalWasteCostOfEvent(event: NormalizedEvent, modelName?: string): number {
  const model = normalizeModelName(event.model ?? modelName);
  const price = DEFAULT_PRICES_PER_MILLION[model] ?? DEFAULT_PRICES_PER_MILLION.unknown;
  if (event.tokens) {
    return (((event.tokens.output ?? 0) * price.output + (event.tokens.cacheCreate ?? 0) * price.cacheCreate) / 1_000_000);
  }
  return ((event.contentTokensEst ?? 0) * price.input) / 1_000_000;
}

function sumTokenUsage(events: NormalizedEvent[]): Omit<CostBreakdown, "estimatedUsd" | "model"> {
  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreateTokens: 0,
    estimatedContentTokens: 0
  };

  for (const event of events) {
    const tokens: TokenUsage = event.tokens ?? {};
    totals.inputTokens += tokens.input ?? 0;
    totals.outputTokens += tokens.output ?? 0;
    totals.cacheReadTokens += tokens.cacheRead ?? 0;
    totals.cacheCreateTokens += tokens.cacheCreate ?? 0;
    totals.estimatedContentTokens += event.contentTokensEst;
  }

  return totals;
}
