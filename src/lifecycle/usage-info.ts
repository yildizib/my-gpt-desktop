import type { ChatUsage, Message, SummarySegment } from "../lib/chat-types";
import { segmentTokens, withSegments } from "./compaction";
import type { CompactionSettings } from "./compaction-settings";
import { contextLimit, estimateRequestTokens } from "./context-budget";

/** What the ⓘ panel of a chat shows (E27-C6). */
export interface UsageInfo {
  /** How full the context is: the last request as the provider counted it, or an estimate. */
  fill: number;
  /** The fill is an estimate, because the provider reported no use yet. */
  fillEstimated: boolean;
  limit: number;
  /** The fill as a share of the limit, 0 to 1 (more than 1 when the context is over the limit). */
  share: number;
  /** Where the chat compacts, as a share of the limit, and the tokens that is. */
  threshold: number;
  thresholdTokens: number;
  autoCompaction: boolean;
  /** The estimate of the next request: the summary segments and the messages after them. */
  nextRequest: number;
  segments: { label: string; level: number; tokens: number }[];
  segmentTokens: number;
}

/**
 * The panel's figures for a chat. The next request is estimated from the segments and the loaded
 * messages after the newest one (older ones are summarized and not sent).
 */
export function usageInfo(input: {
  model: string;
  segments: readonly SummarySegment[];
  messages: readonly Pick<Message, "id" | "role" | "text">[];
  usage: ChatUsage | undefined;
  settings: CompactionSettings;
}): UsageInfo {
  const limit = contextLimit(input.model);
  const upto = input.segments[input.segments.length - 1]?.upto ?? 0;
  const delta = input.messages.filter((item) => item.id > upto);
  const next = estimateRequestTokens(
    withSegments(input.segments, delta).map((item) => ({ role: item.role, content: item.text })),
  );
  const last = input.usage?.last ?? null;
  const fill = last ? last.input + last.output : next;
  return {
    fill,
    fillEstimated: last === null,
    limit,
    share: limit > 0 ? fill / limit : 0,
    threshold: input.settings.ratio,
    thresholdTokens: Math.floor(limit * input.settings.ratio),
    autoCompaction: input.settings.auto,
    nextRequest: next,
    segments: input.segments.map((segment) => ({
      label:
        segment.fromId > 0
          ? `Messages #${segment.fromId}–#${segment.upto}`
          : `Messages up to #${segment.upto}`,
      level: segment.level,
      tokens: segmentTokens([segment]),
    })),
    segmentTokens: segmentTokens(input.segments),
  };
}
