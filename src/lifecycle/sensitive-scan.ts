import { askLocalFindings, type LocalModelMasking } from "./local-masker";
import { findWithRules, type MaskingRule } from "./masking-rules";

/** One private value found in a text: its kind, the value and where it is. */
export interface ScanFinding {
  kind: string;
  text: string;
  start: number;
  end: number;
}

export interface ScanResult {
  findings: ScanFinding[];
  /** How many values of each kind, most first. */
  byKind: { kind: string; count: number }[];
  /** Parts the local model did not answer for (it was missing, slow or failing); they got the rules only. */
  skippedParts: number;
  cancelled: boolean;
}

export interface ScanOptions {
  /** The scan runs only while masking is on; with it off nothing is read or asked. */
  maskingEnabled: boolean;
  rules: readonly MaskingRule[];
  /** The local model; none when it is not available. Only this computer's model is ever passed in. */
  local?: LocalModelMasking | null;
  signal?: AbortSignal;
  /** Called after each part with the parts done and the parts in all. */
  onProgress?: (done: number, total: number) => void;
  /** How much text the local model gets at a time. */
  partChars?: number;
}

const DEFAULT_PART_CHARS = 4000;

const EMPTY: ScanResult = { findings: [], byKind: [], skippedParts: 0, cancelled: false };

function summarise(findings: readonly ScanFinding[]): ScanResult["byKind"] {
  const counts = new Map<string, number>();
  for (const finding of findings) counts.set(finding.kind, (counts.get(finding.kind) ?? 0) + 1);
  return [...counts.entries()]
    .map(([kind, count]) => ({ kind, count }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

/** Every place a value occurs in a part of the text, as findings of the whole text. */
function placesOf(part: string, offset: number, kind: string, value: string): ScanFinding[] {
  const places: ScanFinding[] = [];
  for (let at = part.indexOf(value); at >= 0; at = part.indexOf(value, at + value.length)) {
    places.push({ kind, text: value, start: offset + at, end: offset + at + value.length });
  }
  return places;
}

/**
 * Looks for private values in a text: the masking rules on the whole text, then the local model on
 * parts of it. Nothing leaves this computer. A part the model cannot answer is skipped and the scan
 * still finishes; cancelling stops it and returns what was found so far.
 */
export async function scanText(text: string, options: ScanOptions): Promise<ScanResult> {
  if (!options.maskingEnabled) return EMPTY;
  const found: ScanFinding[] = findWithRules(text, options.rules);
  const partChars = options.partChars ?? DEFAULT_PART_CHARS;
  const parts: { text: string; offset: number }[] = [];
  if (options.local) {
    for (let offset = 0; offset < text.length; offset += partChars) {
      parts.push({ text: text.slice(offset, offset + partChars), offset });
    }
  }
  options.onProgress?.(0, parts.length);

  let skippedParts = 0;
  let cancelled = false;
  for (const [done, part] of parts.entries()) {
    if (options.signal?.aborted) {
      cancelled = true;
      break;
    }
    const answer = options.local ? await askLocalFindings(part.text, options.local) : null;
    if (options.signal?.aborted) {
      cancelled = true;
      break;
    }
    if (answer === null) skippedParts += 1;
    for (const finding of answer ?? []) {
      found.push(...placesOf(part.text, part.offset, finding.kind, finding.text));
    }
    options.onProgress?.(done + 1, parts.length);
  }

  // one value found by the rules and by the model is reported once
  const seen = new Set<string>();
  const findings = found
    .sort((a, b) => a.start - b.start)
    .filter((finding) => {
      const key = `${finding.start}:${finding.end}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return { findings, byKind: summarise(findings), skippedParts, cancelled };
}

/**
 * Where a text holds a value the chat's vault already knows (from earlier messages). Such a value
 * would be masked silently, so the check must list it too. `entries` are `[token, value]` pairs.
 */
export function findKnownValues(
  text: string,
  entries: readonly (readonly [token: string, value: string])[],
): ScanFinding[] {
  const found: ScanFinding[] = [];
  for (const [token, value] of entries) {
    if (value === "") continue;
    const kind = /^<([A-Z][A-Z0-9]*)_\d+>$/.exec(token)?.[1] ?? "OTHER";
    for (let at = text.indexOf(value); at !== -1; at = text.indexOf(value, at + value.length)) {
      found.push({ kind, text: value, start: at, end: at + value.length });
    }
  }
  return found;
}

/** Adds findings that the scan did not report yet (same place = same finding), in text order. */
export function mergeFindings(
  scanned: readonly ScanFinding[],
  extra: readonly ScanFinding[],
): ScanFinding[] {
  const seen = new Set(scanned.map((item) => `${item.start}:${item.end}`));
  const added = extra.filter((item) => !seen.has(`${item.start}:${item.end}`));
  return [...scanned, ...added].sort((a, b) => a.start - b.start);
}

export function countByKind(findings: readonly ScanFinding[]): { kind: string; count: number }[] {
  return summarise(findings);
}
