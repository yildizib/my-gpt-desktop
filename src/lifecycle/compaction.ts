import type { Message, SummarySegment } from "../lib/chat-types";
import { estimateTokens } from "./context-budget";

/** The newest messages always kept word for word, whatever their size (E26-C4). */
export const MIN_KEEP = 2;
/** The share of the trigger budget the newest messages may keep word for word. */
export const KEEP_SHARE = 0.25;
/** The share of the trigger budget a new segment may take, and its ceiling in tokens. */
export const SEGMENT_SHARE = 0.1;
export const SEGMENT_MAX_TOKENS = 4_000;
/** A level with more segments than this, or over `LEVEL_SHARE` of the budget, is rolled up. */
export const MAX_PER_LEVEL = 4;
export const LEVEL_SHARE = 0.2;

/** What the model is asked to write when the older messages are summarized. */
export const SUMMARY_INSTRUCTION =
  "Summarize the conversation above so it can replace those messages in a long chat. " +
  "Keep every decision, fact, name, number, file name, open question and instruction that a " +
  "later answer may need. Write in the language of the conversation. Reply with the summary only.";

/** What the model is asked to write when segments are merged one level up. */
export const MERGE_INSTRUCTION =
  "Merge the summaries above into one summary of the whole span. Keep the decisions, facts, " +
  "names, numbers, file names and open questions; drop what later parts made obsolete. " +
  "Write in the language of the summaries. Reply with the summary only.";

/** The label the summary carries when it is sent as a message. */
export const SUMMARY_LABEL = "Summary of the earlier part of this conversation:\n";

/** How the last segment is given as context when the next one is written. */
export const CONTEXT_LABEL =
  "For context only, the summary of what came before (do not repeat it):\n";

/** The id of the message that stands for the summary; no saved message has it. */
export const SUMMARY_MESSAGE_ID = -2;

type Entry = Pick<Message, "id" | "role" | "text">;

/** The heading of one segment: the range of messages it covers. */
export function segmentHeading(segment: Pick<SummarySegment, "fromId" | "upto">): string {
  return segment.fromId > 0
    ? `[messages ${segment.fromId}–${segment.upto}]`
    : `[messages up to ${segment.upto}]`;
}

/**
 * The history as the model gets it (E26-C3): the active segments, oldest first and each with its
 * range, as one message; then the messages they do not cover.
 */
export function withSegments(
  segments: readonly SummarySegment[],
  history: readonly Entry[],
): Entry[] {
  const newest = segments[segments.length - 1];
  if (!newest) return [...history];
  const rest = history.filter((message) => message.id > newest.upto);
  const text = segments.map((item) => `${segmentHeading(item)}\n${item.text}`).join("\n\n");
  return [{ id: SUMMARY_MESSAGE_ID, role: "user", text: SUMMARY_LABEL + text }, ...rest];
}

/** The budget compaction works with: the share of the model's context that triggers it. */
export function triggerBudget(limit: number, ratio: number): number {
  return Math.floor(limit * ratio);
}

/** The length cap of a new or merged segment, in tokens. */
export function segmentCap(budget: number): number {
  return Math.max(200, Math.min(SEGMENT_MAX_TOKENS, Math.floor(budget * SEGMENT_SHARE)));
}

/**
 * The delta split for a compaction (E26-C4): the newest messages up to `keepTokens` stay (at least
 * `MIN_KEEP`), and a user message is never cut from the answer that follows it. Nothing when
 * nothing older is left to summarize.
 */
export function splitDelta(
  delta: readonly Entry[],
  keepTokens: number,
): { older: Entry[]; recent: Entry[]; fromId: number; upto: number } | null {
  let cut = delta.length;
  let used = 0;
  while (cut > 0) {
    const cost = estimateTokens(delta[cut - 1]?.text ?? "");
    if (delta.length - cut >= MIN_KEEP && used + cost > keepTokens) break;
    used += cost;
    cut -= 1;
  }
  // the kept part does not start with an answer whose question would be summarized
  while (cut > 0 && delta[cut]?.role === "assistant" && delta[cut - 1]?.role === "user") cut -= 1;
  const older = delta.slice(0, cut);
  const first = older[0];
  const last = older[older.length - 1];
  if (!first || !last) return null;
  return { older, recent: delta.slice(cut), fromId: first.id, upto: last.id };
}

/** The tokens the segments take. */
export function segmentTokens(segments: readonly Pick<SummarySegment, "text">[]): number {
  return segments.reduce((sum, item) => sum + estimateTokens(item.text), 0);
}

/**
 * The segments to merge next (E26-C5): on the lowest level that has more than `MAX_PER_LEVEL`
 * segments, or whose segments pass `LEVEL_SHARE` of the budget, its oldest `MAX_PER_LEVEL`.
 * Nothing when every level is within bounds.
 */
export function rollUpPlan(segments: readonly SummarySegment[], budget: number): SummarySegment[] {
  const levels = [...new Set(segments.map((item) => item.level))].sort((a, b) => a - b);
  for (const level of levels) {
    const mine = segments.filter((item) => item.level === level).sort((a, b) => a.upto - b.upto);
    const crowded = mine.length > MAX_PER_LEVEL;
    const heavy = mine.length >= 2 && segmentTokens(mine) > budget * LEVEL_SHARE;
    if (crowded || heavy) return mine.slice(0, MAX_PER_LEVEL);
  }
  return [];
}

/** The instruction with its length cap and the user's own words for this run, if any. */
export function withCap(instruction: string, cap: number, userAsks?: string): string {
  const words = Math.floor(cap * 0.7);
  const asks = userAsks?.trim() ? `\nThe user asks: ${userAsks.trim()}` : "";
  return `${instruction} Keep it under about ${words} words.${asks}`;
}
