import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import readline from "node:readline";
import type {
  NormalizedAction,
  NormalizedEvent,
  NormalizedKind,
  NormalizedRole,
  NormalizedSession,
  TokenUsage
} from "../types.js";
import { estimateTokens, stringifyContent } from "../tokenizer.js";

interface ClaudeRecord {
  type?: string;
  uuid?: string;
  requestId?: string;
  parentUuid?: string | null;
  timestamp?: string;
  sessionId?: string;
  cwd?: string;
  model?: string;
  isMeta?: boolean;
  isSidechain?: boolean;
  message?: {
    role?: string;
    content?: unknown;
    usage?: {
      input_tokens?: number;
      output_tokens?: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
    model?: string;
  };
  toolUseResult?: unknown;
}

interface ClaudeUsage {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

interface ClaudeBlock {
  type?: string;
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
  is_error?: boolean;
}

interface ParsedClaudeRecord {
  record: ClaudeRecord;
  lineNo: number;
}

export async function findClaudeCodeSessionFiles(root = path.join(homedir(), ".claude", "projects")): Promise<string[]> {
  const files: string[] = [];
  await walk(root, files);
  return files.filter((file) => file.endsWith(".jsonl")).sort();
}

export async function parseClaudeCodeSession(filePath: string): Promise<NormalizedSession> {
  const events: NormalizedEvent[] = [];
  const records: ParsedClaudeRecord[] = [];
  const rl = readline.createInterface({
    input: createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity
  });

  let sessionId = path.basename(filePath, ".jsonl");
  let cwd: string | undefined;
  let model: string | undefined;
  let lineNo = 0;

  for await (const line of rl) {
    lineNo += 1;
    if (!line.trim()) continue;

    let record: ClaudeRecord;
    try {
      record = JSON.parse(line) as ClaudeRecord;
    } catch {
      continue;
    }

    if (record.isMeta) continue;
    sessionId = record.sessionId ?? sessionId;
    cwd ??= record.cwd;
    model ??= record.model ?? record.message?.model;
    records.push({ record, lineNo });
  }

  const usageWinnerByKey = new Map<string, ParsedClaudeRecord>();
  for (const parsed of records) {
    if (!hasBillableUsage(parsed.record.message?.usage)) continue;
    usageWinnerByKey.set(usageKey(parsed.record, filePath, parsed.lineNo), parsed);
  }

  for (const parsed of records) {
    const includeUsage = usageWinnerByKey.get(usageKey(parsed.record, filePath, parsed.lineNo)) === parsed;
    const emitted = normalizeClaudeRecord(parsed.record, filePath, parsed.lineNo, events.length, includeUsage);
    events.push(...emitted);
  }

  return {
    source: "claude-code",
    sessionId,
    path: filePath,
    cwd,
    model,
    events: events.map((event, seq) => ({ ...event, seq }))
  };
}

function normalizeClaudeRecord(record: ClaudeRecord, filePath: string, lineNo: number, seqStart: number, includeUsage: boolean): NormalizedEvent[] {
  const blocks = extractBlocks(record);
  if (blocks.length === 0) {
    return [];
  }

  const usage = includeUsage ? mapUsage(record.message?.usage) : undefined;
  let usageAssigned = false;
  const events: NormalizedEvent[] = [];

  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex];
    const normalized = normalizeBlock(block);
    if (!normalized) continue;

    const id = `${record.uuid ?? `${filePath}:${lineNo}`}:${blockIndex}`;
    const contentTokensEst = estimateTokens(normalized.content ?? normalized.tool?.input ?? normalized.result?.content);
    const tokens: TokenUsage | undefined = !usageAssigned && usage ? usage : undefined;
    usageAssigned = usageAssigned || Boolean(tokens);

    events.push({
      id,
      parentId: record.parentUuid ?? undefined,
      sessionId: record.sessionId ?? path.basename(filePath, ".jsonl"),
      seq: seqStart + events.length,
      ts: record.timestamp,
      source: "claude-code",
      cwd: record.cwd,
      model: record.model ?? record.message?.model,
      role: normalized.role,
      kind: normalized.kind,
      content: normalized.content,
      tool: normalized.tool,
      result: normalized.result,
      tokens,
      contentTokensEst,
      action: normalized.action,
      rawType: record.type,
      isSidechain: record.isSidechain
    });
  }

  return events;
}

function extractBlocks(record: ClaudeRecord): ClaudeBlock[] {
  const content = record.message?.content;
  if (Array.isArray(content)) return content as ClaudeBlock[];
  if (typeof content === "string" && content.trim()) {
    return [{ type: record.type === "user" ? "prompt" : "text", content }];
  }
  if (record.toolUseResult != null) {
    return [{ type: "tool_result", content: stringifyContent(record.toolUseResult), is_error: false }];
  }
  return [];
}

function normalizeBlock(block: ClaudeBlock):
  | Pick<NormalizedEvent, "role" | "kind" | "content" | "tool" | "result" | "action">
  | undefined {
  switch (block.type) {
    case "prompt":
      return { role: "user", kind: "prompt", content: stringifyContent(block.content) };
    case "text":
      return { role: "assistant", kind: "text", content: block.text ?? stringifyContent(block.content) };
    case "thinking":
      return { role: "assistant", kind: "thinking", content: block.thinking ?? block.text ?? stringifyContent(block.content) };
    case "tool_use": {
      const name = block.name ?? "unknown";
      return {
        role: "assistant",
        kind: "tool_call",
        tool: { name, input: block.input, callId: block.id },
        action: mapClaudeAction(name, block.input)
      };
    }
    case "tool_result":
      return {
        role: "tool",
        kind: "tool_result",
        result: {
          callId: block.tool_use_id,
          isError: block.is_error,
          content: stringifyContent(block.content)
        },
        content: stringifyContent(block.content)
      };
    default:
      return undefined;
  }
}

function mapUsage(usage?: ClaudeUsage): TokenUsage | undefined {
  if (!usage) return undefined;
  const mapped = {
    input: usage.input_tokens ?? 0,
    output: usage.output_tokens ?? 0,
    cacheCreate: usage.cache_creation_input_tokens ?? 0,
    cacheRead: usage.cache_read_input_tokens ?? 0
  };
  if (mapped.input === 0 && mapped.output === 0 && mapped.cacheCreate === 0 && mapped.cacheRead === 0) {
    return undefined;
  }
  return mapped;
}

function hasBillableUsage(usage?: ClaudeUsage): boolean {
  if (!usage) return false;
  return (
    (usage.input_tokens ?? 0) > 0 ||
    (usage.output_tokens ?? 0) > 0 ||
    (usage.cache_creation_input_tokens ?? 0) > 0 ||
    (usage.cache_read_input_tokens ?? 0) > 0
  );
}

function usageKey(record: ClaudeRecord, filePath: string, lineNo: number): string {
  return record.requestId ?? record.uuid ?? `${filePath}:${lineNo}`;
}

function mapClaudeAction(name: string, input: unknown): NormalizedAction {
  const fields = isRecord(input) ? input : {};
  const lower = name.toLowerCase();

  if (lower === "read" || lower.includes("notebookread")) {
    return { kind: "read", path: stringField(fields, "file_path", "path"), rawName: name };
  }
  if (["write", "edit", "multiedit", "notebookedit"].includes(lower)) {
    return { kind: "write", path: stringField(fields, "file_path", "path"), rawName: name };
  }
  if (lower === "bash") {
    return { kind: "bash", command: stringField(fields, "command"), rawName: name };
  }
  if (lower === "grep") {
    return { kind: "search", query: stringField(fields, "pattern", "query"), rawName: name };
  }
  if (lower === "glob") {
    return { kind: "search", query: stringField(fields, "pattern", "path"), rawName: name };
  }
  if (lower === "webfetch") {
    return { kind: "fetch", url: stringField(fields, "url"), rawName: name };
  }
  if (lower === "websearch") {
    return { kind: "fetch", query: stringField(fields, "query"), rawName: name };
  }
  return { kind: "other", rawName: name };
}

function stringField(record: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") return value;
  }
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function walk(dir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const next = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(next, out);
    } else if (entry.isFile()) {
      out.push(next);
    }
  }
}
