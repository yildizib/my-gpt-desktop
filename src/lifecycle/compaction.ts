import type { Message } from "../lib/chat-types";

/** How many of the newest messages always stay word for word (E25-C11). */
export const KEEP_RECENT = 6;

/** What the model is asked to write when the older messages are summarized. */
export const SUMMARY_INSTRUCTION =
  "Summarize the conversation above so it can replace the older messages in a long chat. " +
  "Keep every decision, fact, name, number, file name, open question and instruction that a " +
  "later answer may need. Write in the language of the conversation. Reply with the summary only.";

/** The label the summary carries when it is sent as a message. */
export const SUMMARY_LABEL = "Summary of the earlier part of this conversation:\n";

/** The id of the message that stands for the summary; no saved message has it. */
export const SUMMARY_MESSAGE_ID = -2;

type Entry = Pick<Message, "id" | "role" | "text">;

/** The history as the model gets it: the summary first, then the messages it does not cover. */
export function applySummary(
  history: readonly Entry[],
  summary: { text: string; upto: number } | null,
): Entry[] {
  if (!summary) return [...history];
  const rest = history.filter((message) => message.id > summary.upto);
  return [{ id: SUMMARY_MESSAGE_ID, role: "user", text: SUMMARY_LABEL + summary.text }, ...rest];
}

/**
 * The part of the (already summary-applied) history that would be summarized, and the id of the
 * last message it covers. Nothing when too few messages are left to be worth it.
 */
export function olderPart(
  history: readonly Entry[],
  keep = KEEP_RECENT,
): { older: Entry[]; upto: number } | null {
  const cut = history.length - keep;
  if (cut <= 1) return null;
  const older = history.slice(0, cut);
  // a summary standing alone has nothing new to fold in
  const real = older.filter((message) => message.id !== SUMMARY_MESSAGE_ID);
  if (real.length === 0) return null;
  const last = real[real.length - 1];
  return last ? { older, upto: last.id } : null;
}
