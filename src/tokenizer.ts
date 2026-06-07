export function estimateTokens(value: unknown): number {
  const text = stringifyContent(value);
  if (!text) return 0;
  // Cheap offline approximation. English/code averages around 3-5 chars/token;
  // using 4 keeps estimates conservative without adding tokenizer deps.
  return Math.max(1, Math.ceil(text.length / 4));
}

export function stringifyContent(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.map(stringifyContent).filter(Boolean).join("\n");
  }
  if (typeof value === "object") {
    const maybeContent = value as Record<string, unknown>;
    if (typeof maybeContent.text === "string") return maybeContent.text;
    if (typeof maybeContent.content === "string") return maybeContent.content;
    return JSON.stringify(value);
  }
  return String(value);
}
