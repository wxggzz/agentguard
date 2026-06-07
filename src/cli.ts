#!/usr/bin/env node
import { stat } from "node:fs/promises";
import { writeFile } from "node:fs/promises";
import { findClaudeCodeSessionFiles, parseClaudeCodeSession } from "./adapters/claudeCode.js";
import { buildDigestFromFiles } from "./analysis/digest.js";
import { buildAnalysisReport } from "./analysis/report.js";
import { estimateSessionCost } from "./pricing.js";
import { loadPrescriptions } from "./prescriptions.js";
import { renderMarkdownDigest } from "./reporters/digestMarkdown.js";
import { renderHtmlReport } from "./reporters/html.js";
import { renderMarkdownReport } from "./reporters/markdown.js";
import type { DigestSortKey } from "./types.js";

const args = process.argv.slice(2);
const command = args[0] ?? "help";

process.on("unhandledRejection", (error) => {
  console.error(`AgentGuard: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
process.on("uncaughtException", (error) => {
  console.error(`AgentGuard: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

if (command === "inspect") {
  const target = positionalArg(args.slice(1)) ?? "--latest";
  const file = target === "--latest" ? await latestClaudeSession() : target;
  const session = await parseClaudeCodeSession(file);
  const cost = estimateSessionCost(session.events);
  const counts = countBy(session.events.map((event) => event.kind));
  const actions = countBy(session.events.map((event) => event.action?.kind).filter(Boolean) as string[]);

  console.log(
    JSON.stringify(
      {
        source: session.source,
        sessionId: session.sessionId,
        path: session.path,
        cwd: session.cwd,
        model: session.model,
        events: session.events.length,
        counts,
        actions,
        cost
      },
      null,
      2
    )
  );
} else if (command === "report") {
  const rest = args.slice(1);
  const target = positionalArg(rest) ?? "--latest";
  const file = target === "--latest" ? await latestClaudeSession() : target;
  const session = await parseClaudeCodeSession(file);
  const prescriptions = await loadPrescriptions();
  const report = buildAnalysisReport(session);
  const format = rest.includes("--html") ? "html" : rest.includes("--json") ? "json" : "md";
  const out = optionValue(rest, "--out");
  const rendered =
    format === "html"
      ? renderHtmlReport(report, prescriptions)
      : format === "json"
        ? JSON.stringify(report, null, 2)
        : renderMarkdownReport(report, prescriptions);

  if (out) {
    await writeFile(out, rendered);
    console.error(`Wrote ${out}`);
  } else {
    console.log(rendered);
  }
} else if (command === "digest") {
  const rest = args.slice(1);
  const files = await findClaudeCodeSessionFiles();
  const prescriptions = await loadPrescriptions();
  const by = parseSortKey(optionValue(rest, "--by") ?? "waste");
  const sinceDays = parseSinceDays(optionValue(rest, "--since"));
  const digest = await buildDigestFromFiles(files, { by, sinceDays, prescriptions });
  const rendered = rest.includes("--json") ? JSON.stringify(digest, null, 2) : renderMarkdownDigest(digest);

  console.log(rendered);
} else {
  console.log(`agentguard

Usage:
  agentguard inspect [<claude-jsonl> | --latest]
  agentguard report  [<claude-jsonl> | --latest] [--md|--html|--json] [--out <path>]
  agentguard digest  [--since 30d] [--by waste|cost|count] [--json]

Status:
  report runs repeated_read/context_bloat/failed_retry/zero_progress_loop and renders prescriptions.
  digest scans ~/.claude/projects and aggregates waste sources into a prioritized repair list.
`);
}

async function latestClaudeSession(): Promise<string> {
  const files = await findClaudeCodeSessionFiles();
  if (files.length === 0) {
    throw new Error("No Claude Code JSONL sessions found under ~/.claude/projects. Run Claude Code once, or pass a JSONL path explicitly.");
  }

  let latest = files[0]!;
  let latestMtime = 0;
  for (const file of files) {
    const info = await stat(file);
    if (info.mtimeMs > latestMtime) {
      latest = file;
      latestMtime = info.mtimeMs;
    }
  }
  return latest;
}

function countBy(values: string[]): Record<string, number> {
  return values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] ?? 0) + 1;
    return acc;
  }, {});
}

function positionalArg(values: string[]): string | undefined {
  const optionsWithValues = new Set(["--out"]);
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index]!;
    if (optionsWithValues.has(value)) {
      index += 1;
      continue;
    }
    if (!value.startsWith("--")) return value;
  }
  return undefined;
}

function optionValue(values: string[], option: string): string | undefined {
  const index = values.indexOf(option);
  if (index < 0) return undefined;
  return values[index + 1];
}

function parseSortKey(value: string): DigestSortKey {
  if (value === "waste" || value === "cost" || value === "count") return value;
  throw new Error(`Invalid --by value: ${value}. Expected waste, cost, or count.`);
}

function parseSinceDays(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = value.trim().match(/^(\d+)(d)?$/i);
  if (!match) throw new Error(`Invalid --since value: ${value}. Use a value like 30d.`);
  const days = Number(match[1]);
  if (!Number.isFinite(days) || days <= 0) throw new Error(`Invalid --since value: ${value}. Days must be positive.`);
  return days;
}
