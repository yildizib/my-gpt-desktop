import type { TransformHook } from "./hook-pipeline";
import type { MaskVault } from "./mask-vault";
import { buildMaskingPrompt } from "./masking-skill";

/** One piece of a message that the local model wants masked. */
export interface Finding {
  text: string;
  kind: string;
}

/** Sends a prompt to the local model; `null` when it cannot answer. Must not throw. */
export type AskLocalModel = (prompt: string) => Promise<string | null>;

export interface LocalModelMasking {
  ask: AskLocalModel;
  skill: string;
  /** Asks the model to look at an image (base64 data); `null` when it cannot answer. Must not throw. */
  askAboutImage?: (prompt: string, imageData: string) => Promise<string | null>;
  /** Longer waits are given up on, and the message goes on with the code filter alone. */
  timeoutMs?: number;
}

const KINDS = new Set(["NAME", "SECRET", "ADDRESS", "PHONE", "ACCOUNT", "CENSOR", "OTHER"]);
const PLACEHOLDER = /<[A-Z][A-Z0-9]*_\d+>/;
const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * The findings in a model answer. Anything unreadable is ignored: the answer may carry prose or a
 * code fence around the list, and every piece must be an exact part of the message.
 */
export function parseFindings(answer: string, message: string): Finding[] {
  const start = answer.indexOf("[");
  const end = answer.lastIndexOf("]");
  if (start < 0 || end < start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(answer.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const found = new Map<string, Finding>();
  for (const item of parsed) {
    const text = (item as { text?: unknown } | null)?.text;
    if (typeof text !== "string" || text.length < 2) continue;
    if (!message.includes(text) || PLACEHOLDER.test(text)) continue;
    const rawKind = String((item as { kind?: unknown }).kind ?? "").toUpperCase();
    found.set(text, { text, kind: KINDS.has(rawKind) ? rawKind : "OTHER" });
  }
  return [...found.values()];
}

export function withTimeout<T>(work: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(onTimeout), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Asks the local model what else in the message should be masked and puts the pieces into the
 * vault, the same place the code filter uses. A model that is missing, slow or confused adds nothing
 * and raises no error.
 */
export async function addLocalFindings(
  vault: Pick<MaskVault, "mask">,
  message: string,
  local: LocalModelMasking,
): Promise<number> {
  const findings = (await askLocalFindings(message, local)) ?? [];
  for (const finding of findings) vault.mask(finding.kind, finding.text);
  return findings.length;
}

/** What the local model finds in a text; `null` when it did not answer (missing, slow or failing). */
export async function askLocalFindings(
  message: string,
  local: LocalModelMasking,
): Promise<Finding[] | null> {
  let answer: string | null = null;
  try {
    answer = await withTimeout(
      local.ask(buildMaskingPrompt(local.skill, message)),
      local.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      null,
    );
  } catch {
    return null;
  }
  return answer === null ? null : parseFindings(answer, message);
}

/**
 * Masks every value the vault already knows, in every message of the history. This keeps what the
 * local model found in earlier turns masked without asking it again.
 */
export function createKnownValueMasker(vault: Pick<MaskVault, "maskAll">): TransformHook<string> {
  return {
    kind: "transform",
    id: "known-value-masker",
    stage: "input:transform",
    priority: 2,
    critical: true,
    run: (text) => vault.maskAll(text),
  };
}
