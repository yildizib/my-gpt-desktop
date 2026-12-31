import { useCallback, useEffect, useRef, useState } from "react";
import { VList, type VListHandle } from "virtua";
import type { ChatMessage, Compaction, SummarySegment } from "../../lib/chat-types";
import { formatTokens } from "../../lifecycle/context-budget";
import type { CompactingState } from "../../store/app-store";
import { MessageItem } from "./MessageItem";
import { isNearBottom } from "./scroll";

interface MessageListProps {
  messages: ChatMessage[];
  modelName: string;
  /** The active summary segments, each shown as a marker after the last message it covers. */
  summaries?: readonly SummarySegment[];
  /** How many items to render when there is no layout yet (server rendering and tests). */
  initialRenderCount?: number;
  /** Whether the chat has messages older than the list holds (E26-C12). */
  hasOlder?: boolean;
  /** Asks for the page before the first message; called near the top of the list. */
  onLoadOlder?: () => void;
  /** Asks for a long list to be cut to its last page; called when the view follows the bottom. */
  onTrim?: () => void;
  /** The chat's compactions, each a card after the newest message it saw (E27-C10). */
  compactions?: readonly Compaction[];
  /** The running compaction, shown as the last line with its progress (E27-C9). */
  compacting?: CompactingState;
  onStopCompacting?: () => void;
}

/** How close to the top, in pixels, the older page is asked for. */
const LOAD_OLDER_MARGIN = 600;

/** Virtualized list: only the messages near the viewport are mounted, however long the chat is. */
export function MessageList({
  messages,
  modelName,
  summaries = [],
  initialRenderCount,
  hasOlder = false,
  onLoadOlder,
  onTrim,
  compactions = [],
  compacting,
  onStopCompacting,
}: MessageListProps) {
  const listRef = useRef<VListHandle>(null);
  // Whether the view follows the newest text. Scrolling up by hand turns it off at once: the
  // list's own scroll-to-end correction fires scroll events that look like "at the bottom", so
  // the scroll offset alone cannot tell a user's scroll from the list's.
  const following = useRef(true);
  const userScrolledDown = useRef(false);
  const last = messages[messages.length - 1];

  // Messages added or cut at the start keep the view where it is (virtua's `shift`): it is on
  // only for the render in which the first message changed, never when one is added at the end.
  const firstId = messages.find((message) => message.id > 0)?.id;
  const shownFirst = useRef(firstId);
  const shift = shownFirst.current !== undefined && firstId !== shownFirst.current;
  useEffect(() => {
    shownFirst.current = firstId;
  }, [firstId]);

  // the latest props, for the scroll and wheel handlers
  const paging = useRef({ hasOlder, onLoadOlder, onTrim, firstId });
  paging.current = { hasOlder, onLoadOlder, onTrim, firstId };
  // One page per arrival near the top: a fast scroll reaches the top again before the list has
  // moved back to its place, and without this every scroll event would ask for one more page.
  // Leaving the top, the end of a scroll, or a wheel up once the page is in asks again.
  const armed = useRef(true);
  const askedAt = useRef<number | undefined>(undefined);
  const nearTop = useCallback(() => {
    const list = listRef.current;
    if (!list || !armed.current || !paging.current.hasOlder) return;
    if (list.scrollOffset < LOAD_OLDER_MARGIN) {
      armed.current = false;
      askedAt.current = paging.current.firstId;
      paging.current.onLoadOlder?.();
    }
  }, []);
  const atBottom = useCallback(() => {
    if (following.current) paging.current.onTrim?.();
  }, []);

  // a page too short to scroll cannot reach the top by scrolling: the older page is asked at once
  // biome-ignore lint/correctness/useExhaustiveDependencies: checked again when the list changes
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const list = listRef.current;
      if (list && hasOlder && list.scrollSize <= list.viewportSize) onLoadOlder?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [messages.length, hasOlder]);

  // a segment's marker and a compaction's card stand right after the last message they cover
  const items = messages.flatMap((message, index) => {
    const next = messages[index + 1];
    const endsAt = (id: number) =>
      message.id > 0 && message.id <= id && (!next || next.id > id || next.id < 0);
    return [
      <MessageItem key={message.id} message={message} modelName={modelName} />,
      ...summaries
        .filter((segment) => endsAt(segment.upto))
        .map((segment) => <SummaryMarker key={`summary-${segment.id}`} text={segment.text} />),
      ...compactions
        .filter((item) => endsAt(item.afterId))
        .map((item) => <CompactionCard key={`compaction-${item.id}`} compaction={item} />),
    ];
  });
  if (compacting) {
    items.push(
      <CompactingLine key="compacting" state={compacting} onStop={() => onStopCompacting?.()} />,
    );
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when an item is added or its text grows
  useEffect(() => {
    // sending a message always brings the conversation back to the bottom
    if (last?.role === "user") following.current = true;
    if (following.current) {
      listRef.current?.scrollToIndex(items.length - 1, { align: "end" });
      if (last?.role === "user") atBottom();
    }
  }, [items.length, last?.text, compacting?.percent]);

  useEffect(() => {
    const insideList = (event: Event) =>
      event.target instanceof Element && event.target.closest(".messages") !== null;
    function onWheel(event: WheelEvent) {
      if (!insideList(event)) return;
      if (event.deltaY < 0) {
        following.current = false;
        if (paging.current.firstId !== askedAt.current) armed.current = true;
        nearTop();
      } else if (event.deltaY > 0) userScrolledDown.current = true;
    }
    function onPointerDown(event: Event) {
      // a drag on the scrollbar or a touch can go either way; the scroll position decides
      if (insideList(event)) userScrolledDown.current = true;
    }
    document.addEventListener("wheel", onWheel, { passive: true, capture: true });
    document.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      document.removeEventListener("wheel", onWheel, { capture: true });
      document.removeEventListener("pointerdown", onPointerDown, { capture: true });
    };
  }, [nearTop]);

  return (
    <VList
      ref={listRef}
      className="messages"
      ssrCount={initialRenderCount}
      shift={shift}
      onScrollEnd={() => {
        armed.current = true;
      }}
      onScroll={(offset) => {
        const list = listRef.current;
        if (!list) return;
        if (offset >= LOAD_OLDER_MARGIN) armed.current = true;
        if (!isNearBottom(offset, list.viewportSize, list.scrollSize)) {
          following.current = false;
          nearTop();
        } else if (userScrolledDown.current) {
          // the user reached the bottom again
          following.current = true;
          userScrolledDown.current = false;
          atBottom();
        }
      }}
    >
      {items}
    </VList>
  );
}

/** Where the earlier messages were summarized; the summary text can be opened. */
function SummaryMarker({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="summary-marker">
      <button
        type="button"
        className="summary-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Earlier messages summarized
      </button>
      {open && <pre className="summary-text">{text}</pre>}
    </div>
  );
}

/** The last line while a chat compacts: the step, an estimated percentage and Stop (E27-C9). */
function CompactingLine({ state, onStop }: { state: CompactingState; onStop: () => void }) {
  const label = state.phase === "merge" ? "Merging summaries…" : "Compacting…";
  return (
    <div className="compacting-line" role="status" aria-label="Compacting">
      <span className="compacting-spin" aria-hidden="true" />
      <span className="compacting-label">{label}</span>
      <span className="compacting-percent">{state.percent}%</span>
      <span className="compacting-bar" aria-hidden="true">
        <span style={{ width: `${state.percent}%` }} />
      </span>
      <button type="button" className="compacting-stop" onClick={onStop}>
        ■ Stop
      </button>
    </div>
  );
}

/**
 * What a compaction left (E27-C10): the tokens before and after and the summary, shown in the
 * chat as if it had been sent. It is only shown; the model gets the summary segments instead.
 */
function CompactionCard({ compaction }: { compaction: Compaction }) {
  return (
    <article className="compaction-card" aria-label="Compacted">
      <header className="compaction-head">
        <span className="compaction-title">Chat compacted</span>
        <span className="compaction-tokens">
          {formatTokens(compaction.beforeTokens)} → {formatTokens(compaction.afterTokens)} tokens
        </span>
      </header>
      <div className="compaction-text">{compaction.text}</div>
    </article>
  );
}
