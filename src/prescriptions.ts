import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import type { Finding } from "./types.js";

export interface Prescription {
  id: string;
  detector: string;
  when?: string;
  realtime?: boolean;
  message: string;
  doc: string;
}

export interface RenderedPrescription {
  id: string;
  message: string;
  doc: string;
}

let cached: Prescription[] | undefined;
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const defaultPrescriptionPath = path.join(packageRoot, "prescriptions", "core.yaml");

export async function loadPrescriptions(filePath = defaultPrescriptionPath): Promise<Prescription[]> {
  if (cached && filePath === defaultPrescriptionPath) return cached;
  const raw = await readFile(filePath, "utf8");
  const parsed = parse(raw) as Prescription[];
  if (filePath === defaultPrescriptionPath) cached = parsed;
  return parsed;
}

export function renderPrescription(finding: Finding, prescriptions: Prescription[]): RenderedPrescription | undefined {
  const candidates = prescriptions.filter((item) => item.detector === finding.detector);
  const selected =
    candidates.find((item) => item.id === finding.prescriptionId && matchesWhen(item, finding)) ??
    candidates.find((item) => matchesWhen(item, finding));
  if (!selected) return undefined;
  return {
    id: selected.id,
    message: interpolate(selected.message, finding),
    doc: selected.doc
  };
}

function matchesWhen(prescription: Prescription, finding: Finding): boolean {
  if (!prescription.when) return true;
  const match = prescription.when.match(/^(\w+)\s+matches\s+\/(.+)\/([a-z]*)$/i);
  if (!match) return true;
  const [, field, pattern, flags] = match;
  const value = String(finding.data[field ?? ""] ?? "");
  return new RegExp(pattern, flags).test(value);
}

function interpolate(template: string, finding: Finding): string {
  return template.replace(/\{(\w+)\}/g, (_placeholder, key: string) => {
    const value = finding.data[key] ?? (finding as unknown as Record<string, unknown>)[key];
    return value == null ? "" : String(value);
  });
}
