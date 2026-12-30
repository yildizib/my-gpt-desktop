import type { OutboundMessage } from "./outbound";

/** Compaction is needed when a request would use more than this share of the model's context. */
export const COMPACTION_RATIO = 0.8;

/** What an image costs the request, whatever its size (a rough middle of the providers). */
const IMAGE_TOKENS = 1500;
/** Each message carries its role and framing. */
const MESSAGE_OVERHEAD = 4;
/** Code and non-English text use more tokens per character than prose, so the estimate is on the high side. */
const CHARS_PER_TOKEN = 3.5;

/** Context sizes by model id prefix, longest prefix first. The first match wins. */
const LIMITS: [prefix: string, tokens: number][] = [
  ["ollama:", 4_096],
  ["gpt-4.1", 1_000_000],
  ["gpt-5", 400_000],
  ["gpt-4", 128_000],
  ["o1", 200_000],
  ["o3", 200_000],
  ["o4", 200_000],
  ["claude", 200_000],
  ["gemini", 1_000_000],
];

/** Used for a model that is not in the table: small enough to be safe. */
export const DEFAULT_CONTEXT_LIMIT = 32_000;

/** How many tokens a text takes, estimated (the providers count their own; this only has to be close). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** The estimate for a whole request: every message, its tool calls and its images. */
export function estimateRequestTokens(messages: readonly OutboundMessage[], images = 0): number {
  let total = images * IMAGE_TOKENS;
  for (const message of messages) {
    total += MESSAGE_OVERHEAD + estimateTokens(message.content);
    for (const call of message.toolCalls ?? []) {
      total += estimateTokens(call.name) + estimateTokens(call.arguments);
    }
  }
  return total;
}

/** The context size of a model, in tokens. */
export function contextLimit(modelId: string): number {
  const id = modelId.toLowerCase();
  return LIMITS.find(([prefix]) => id.startsWith(prefix))?.[1] ?? DEFAULT_CONTEXT_LIMIT;
}

export interface ContextUse {
  tokens: number;
  limit: number;
  /** The request would use more than 80 % of the context. */
  needsCompaction: boolean;
}

/** How full the context would be with this request, and whether the history must be compacted first. */
export function contextUse(
  messages: readonly OutboundMessage[],
  modelId: string,
  images = 0,
  ratio = COMPACTION_RATIO,
): ContextUse {
  const tokens = estimateRequestTokens(messages, images);
  const limit = contextLimit(modelId);
  return { tokens, limit, needsCompaction: tokens > limit * ratio };
}

/** Tokens as a short label: "950", "42k", "1M". */
export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 100_000) / 10}M`.replace(".0M", "M");
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}k`;
  return String(tokens);
}
