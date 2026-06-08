#!/usr/bin/env node
import { stat } from "node:fs/promises";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { findClaudeCodeSessionFiles, parseClaudeCodeSession } from "./adapters/claudeCode.js";
import { buildDigestFromFiles } from "./analysis/digest.js";
import { buildAnalysisReport } from "./analysis/report.js";
import { estimateSessionCost } from "./pricing.js";
import { loadPrescriptions } from "./prescriptions.js";
import { renderMarkdownDigest } from "./reporters/digestMarkdown.js";
import { renderHtmlReport } from "./reporters/html.js";
import { renderMarkdownReport } from "./reporters/markdown.js";
import { createWatchState, evaluateWatch, type WatchAlert, type WatchState } from "./analysis/watch.js";
import type { DigestSortKey, NormalizedSession } from "./types.js";

const args = process.argv.slice(2);
const command = args[0] ?? "help";
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const sampleSessionPath = path.join(packageRoot, "samples", "realistic-bad-session.jsonl");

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
  const file = await resolveReportTarget(rest);
  await renderReportFile(file, rest);
} else if (command === "digest") {
  const rest = args.slice(1);
  const files = await findClaudeCodeSessionFiles();
  const prescriptions = await loadPrescriptions();
  const by = parseSortKey(optionValue(rest, "--by") ?? "waste");
  const sinceDays = parseSinceDays(optionValue(rest, "--since"));
  const digest = await buildDigestFromFiles(files, { by, sinceDays, prescriptions });
  const rendered = rest.includes("--json") ? JSON.stringify(digest, null, 2) : renderMarkdownDigest(digest);

  console.log(rendered);
} else if (command === "demo") {
  const rest = args.slice(1);
  const out = optionValue(rest, "--out") ?? "agentguard-demo.html";
  await renderReportFile(sampleSessionPath, rest.includes("--md") || rest.includes("--json") ? rest : [...rest, "--html", "--out", out]);
} else if (command === "watch") {
  await runWatchCommand(args.slice(1));
} else {
  console.log(`agentguard

Usage:
  agentguard inspect [<claude-jsonl> | --latest]
  agentguard report  [<claude-jsonl> | --latest | --sample] [--md|--html|--json] [--out <path>]
  agentguard digest  [--since 30d] [--by waste|cost|count] [--json]
  agentguard demo    [--out agentguard-demo.html]
  agentguard watch   [<claude-jsonl> | --latest | --sample | --session <path>] [--project <path>] [--budget <usd>] [--interval 2s] [--once] [--json]

Status:
  report runs repeated_read/context_bloat/failed_retry/zero_progress_loop and renders prescriptions.
  digest scans ~/.claude/projects and aggregates waste sources into a prioritized repair list.
  demo renders the bundled sanitized bad session so new users can see AgentGuard immediately.
  watch is observe-only: it prints realtime warnings, but never interrupts or kills your agent.
`);
}

async function resolveReportTarget(values: string[]): Promise<string> {
  if (values.includes("--sample")) return sampleSessionPath;
  const target = positionalArg(values) ?? "--latest";
  return target === "--latest" ? latestClaudeSession() : target;
}

async function renderReportFile(file: string, values: string[]): Promise<void> {
  const session = await parseClaudeCodeSession(file);
  const prescriptions = await loadPrescriptions();
  const report = buildAnalysisReport(session);
  const format = values.includes("--html") ? "html" : values.includes("--json") ? "json" : "md";
  const out = optionValue(values, "--out");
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
}

async function runWatchCommand(values: string[]): Promise<void> {
  const target = resolveWatchTarget(values);
  const intervalMs = parseDurationMs(optionValue(values, "--interval") ?? "2s");
  const budgetUsd = parseOptionalNumber(optionValue(values, "--budget")) ?? 5;
  const once = values.includes("--once");
  const json = values.includes("--json");
  const state = createWatchState();
  let lastFile: string | undefined;

  if (!once && !json) {
    console.error("AgentGuard watch started in observe-only mode. Press Ctrl+C to stop.");
  }

  let stopped = false;
  process.once("SIGINT", () => {
    stopped = true;
    if (!json) console.error("\nAgentGuard watch stopped.");
  });

  do {
    const file = await resolveWatchFile(target);
    if (file !== lastFile) {
      lastFile = file;
      state.alertedKeys.clear();
      if (!json && !once) console.error(`Watching ${file}`);
    }

    const session = await parseClaudeCodeSession(file);
    const alerts = emitWatchAlerts(session, state, { budgetUsd, json });
    if (once && alerts === 0 && !json) {
      console.log(`AgentGuard watch: no realtime alerts for ${session.sessionId}. Total cost $${estimateSessionCost(session.events).estimatedUsd.toFixed(2)}.`);
    }

    if (once) break;
    await sleep(intervalMs);
  } while (!stopped);
}

type WatchTarget =
  | { kind: "file"; file: string }
  | { kind: "latest"; projectRoot?: string };

function resolveWatchTarget(values: string[]): WatchTarget {
  if (values.includes("--sample")) return { kind: "file", file: sampleSessionPath };
  const session = optionValue(values, "--session");
  if (session) return { kind: "file", file: session };
  const positional = positionalArg(values);
  if (positional && positional !== "--latest") return { kind: "file", file: positional };
  return { kind: "latest", projectRoot: optionValue(values, "--project") };
}

async function resolveWatchFile(target: WatchTarget): Promise<string> {
  return target.kind === "file" ? target.file : latestClaudeSession(target.projectRoot);
}

function emitWatchAlerts(session: NormalizedSession, state: WatchState, options: { budgetUsd: number; json: boolean }): number {
  const { alerts } = evaluateWatch(session, state, { budgetUsd: options.budgetUsd });
  for (const alert of alerts) {
    if (options.json) {
      console.log(JSON.stringify(alert));
    } else {
      console.log(renderWatchAlert(alert));
    }
  }
  return alerts.length;
}

function renderWatchAlert(alert: WatchAlert): string {
  const lines = [
    "",
    `AgentGuard watch alert`,
    `Session: ${alert.sessionId}`,
    `File: ${alert.path}`,
    `Trigger: ${alert.detector ?? alert.type}${alert.triggerSeq != null ? ` detected at step ${alert.triggerSeq}` : ""}`,
    ...(alert.seq != null && alert.seq !== alert.triggerSeq ? [`Suggested interrupt: step ${alert.seq}`] : []),
    `Cost: $${alert.totalCostUsd.toFixed(2)} total, ~$${alert.estimatedWasteUsd.toFixed(2)} current signal`,
    `Confidence: ${alert.confidence}`,
    "",
    alert.message
  ];

  if (alert.evidence.length > 0) {
    lines.push("", "Evidence:");
    for (const evidence of alert.evidence) {
      lines.push(`- ${evidence.seq != null ? `Step ${evidence.seq}: ` : ""}${evidence.detail}`);
    }
  }

  return lines.join("\n");
}

async function latestClaudeSession(root?: string): Promise<string> {
  const files = await findClaudeCodeSessionFiles(root);
  if (files.length === 0) {
    throw new Error("No Claude Code JSONL sessions found. Run Claude Code once, use --sample, or pass a JSONL path explicitly.");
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
  const optionsWithValues = new Set(["--out", "--session", "--project", "--budget", "--interval", "--since", "--by"]);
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

function parseOptionalNumber(value: string | undefined): number | undefined {
  if (value == null) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new Error(`Invalid number: ${value}`);
  return parsed;
}

function parseDurationMs(value: string): number {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)(ms|s)?$/i);
  if (!match) throw new Error(`Invalid --interval value: ${value}. Use values like 500ms or 2s.`);
  const amount = Number(match[1]);
  const unit = (match[2] ?? "ms").toLowerCase();
  const ms = unit === "s" ? amount * 1000 : amount;
  if (!Number.isFinite(ms) || ms < 250) throw new Error(`Invalid --interval value: ${value}. Minimum interval is 250ms.`);
  return ms;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
