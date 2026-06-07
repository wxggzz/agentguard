export type SourceName = "claude-code" | "codex";

export type NormalizedRole = "user" | "assistant" | "tool" | "system";

export type NormalizedKind =
  | "prompt"
  | "text"
  | "thinking"
  | "tool_call"
  | "tool_result"
  | "meta";

export type ActionKind = "read" | "write" | "bash" | "search" | "fetch" | "other";

export interface TokenUsage {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheCreate?: number;
}

export interface NormalizedAction {
  kind: ActionKind;
  path?: string;
  command?: string;
  query?: string;
  url?: string;
  rawName?: string;
}

export interface NormalizedToolCall {
  name: string;
  input?: unknown;
  callId?: string;
}

export interface NormalizedToolResult {
  callId?: string;
  isError?: boolean;
  exitCode?: number;
  content?: string;
}

export interface NormalizedEvent {
  id: string;
  parentId?: string;
  sessionId: string;
  seq: number;
  ts?: string;
  source: SourceName;
  cwd?: string;
  model?: string;
  role: NormalizedRole;
  kind: NormalizedKind;
  content?: string;
  tool?: NormalizedToolCall;
  result?: NormalizedToolResult;
  tokens?: TokenUsage;
  contentTokensEst: number;
  action?: NormalizedAction;
  rawType?: string;
  isSidechain?: boolean;
}

export interface NormalizedSession {
  source: SourceName;
  sessionId: string;
  path: string;
  cwd?: string;
  model?: string;
  events: NormalizedEvent[];
}

export interface CostBreakdown {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  estimatedContentTokens: number;
  estimatedUsd: number;
  model: string;
}

export type Severity = "info" | "warn" | "critical";
export type Confidence = "high" | "medium" | "low";

export interface FindingEvidence {
  seq?: number;
  ts?: string;
  detail: string;
}

export interface Finding {
  detector: string;
  severity: Severity;
  confidence: Confidence;
  title: string;
  evidence: FindingEvidence[];
  prescriptionId?: string;
  wastedTokens: number;
  wastedCost: number;
  wastedEventIds: string[];
  data: Record<string, unknown>;
}

export interface Verdict {
  seq: number;
  text: string;
  estimatedSavingsUsd: number;
}

export interface AnalysisReport {
  session: NormalizedSession;
  totalCost: number;
  totalWaste: number;
  wastePct: number;
  totalTokens: number;
  wastedTokens: number;
  causeOfDeath?: string;
  verdict?: Verdict;
  healthy: boolean;
  findings: Finding[];
  hints: Finding[];
}

export type DigestSortKey = "waste" | "cost" | "count";

export interface DigestExample {
  sessionId: string;
  cwd?: string;
  seq?: number;
  title: string;
}

export interface DigestSource {
  key: string;
  detector: string;
  title: string;
  totalWaste: number;
  wastedTokens: number;
  findingCount: number;
  sessionCount: number;
  affectedCost: number;
  prescription?: string;
  docs?: string;
  examples: DigestExample[];
}

export interface DigestReport {
  generatedAt: string;
  sinceDays?: number;
  scannedFiles: number;
  skippedFiles: number;
  sessions: number;
  totalCost: number;
  totalWaste: number;
  wastePct: number;
  sortBy: DigestSortKey;
  sources: DigestSource[];
  errors: Array<{ file: string; message: string }>;
}
