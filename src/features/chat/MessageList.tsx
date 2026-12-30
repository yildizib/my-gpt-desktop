import { useEffect, useRef, useState } from "react";
import { VList, type VListHandle } from "virtua";
import type { ChatMessage, SummarySegment } from "../../lib/chat-types";
import { MessageItem } from "./MessageItem";
import { isNearBottom } from "./scroll";

interface MessageListProps {
  messages: ChatMessage[];
  modelName: string;
  /** The active summary segments, each shown as a marker after the last message it covers. */
  summaries?: readonly SummarySegment[];
  /** How many items to render when there is no layout yet (server rendering and tests). */
  initialRenderCount?: number;
}

/** Virtualized list: only the messages near the viewport are mounted, however long the chat is. */
export function MessageList({
  messages,
  modelName,
  summaries = [],
  initialRenderCount,
}: MessageListProps) {
  const listRef = useRef<VListHandle>(null);
  // Whether the view follows the newest text. Scrolling up by hand turns it off at once: the
  // list's own scroll-to-end correction fires scroll events that look like "at the bottom", so
  // the scroll offset alone cannot tell a user's scroll from the list's.
  const following = useRef(true);
  const userScrolledDown = useRef(false);
  const last = messages[messages.length - 1];

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when a message is added or its text grows
  useEffect(() => {
    // sending a message always brings the conversation back to the bottom
    if (last?.role === "user") following.current = true;
    if (following.current) {
      listRef.current?.scrollToIndex(messages.length - 1, { align: "end" });
    }
  }, [messages.length, last?.text]);

  useEffect(() => {
    const insideList = (event: Event) =>
      event.target instanceof Element && event.target.closest(".messages") !== null;
    function onWheel(event: WheelEvent) {
      if (!insideList(event)) return;
      if (event.deltaY < 0) following.current = false;
      else if (event.deltaY > 0) userScrolledDown.current = true;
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
  }, []);

  return (
    <VList
      ref={listRef}
      className="messages"
      ssrCount={initialRenderCount}
      onScroll={(offset) => {
        const list = listRef.current;
        if (!list) return;
        if (!isNearBottom(offset, list.viewportSize, list.scrollSize)) {
          following.current = false;
        } else if (userScrolledDown.current) {
          // the user reached the bottom again
          following.current = true;
          userScrolledDown.current = false;
        }
      }}
    >
      {messages.flatMap((message, index) => {
        const item = <MessageItem key={message.id} message={message} modelName={modelName} />;
        // a segment's marker stands right after the last message it covers
        const next = messages[index + 1];
        const ending = summaries.filter(
          (segment) =>
            message.id > 0 &&
            message.id <= segment.upto &&
            (!next || next.id > segment.upto || next.id < 0),
        );
        return [
          item,
          ...ending.map((segment) => (
            <SummaryMarker key={`summary-${segment.id}`} text={segment.text} />
          )),
        ];
      })}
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
