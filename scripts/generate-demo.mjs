#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import {
  buildAnalysisReport,
  loadPrescriptions,
  parseClaudeCodeSession,
  renderHtmlReport,
  renderMarkdownReport
} from "../dist/src/index.js";

const root = process.cwd();
const outDir = path.join(root, "assets");
const fixture = path.join(root, "fixtures", "realistic-bad-session.jsonl");
const htmlPath = path.join(outDir, "agentguard-report.html");
const mdPath = path.join(outDir, "agentguard-report.md");
const pngPath = path.join(outDir, "agentguard-report.png");

await mkdir(outDir, { recursive: true });

const session = await parseClaudeCodeSession(fixture);
const report = buildAnalysisReport(session);
const prescriptions = await loadPrescriptions();
await writeFile(htmlPath, renderHtmlReport(report, prescriptions));
await writeFile(mdPath, renderMarkdownReport(report, prescriptions));

let browser;
try {
  browser = await chromium.launch({ headless: true });
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  throw new Error(`${message}\n\nPlaywright browser is missing. Run: npx playwright install chromium`);
}

const page = await browser.newPage({ viewport: { width: 1280, height: 1100 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(htmlPath).href);
await page.screenshot({ path: pngPath, fullPage: true });
await browser.close();

console.log(`Demo HTML: ${htmlPath}`);
console.log(`Demo Markdown: ${mdPath}`);
console.log(`Demo screenshot: ${pngPath}`);
