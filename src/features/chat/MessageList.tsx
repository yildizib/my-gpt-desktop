import { useEffect, useRef } from "react";
import { VList, type VListHandle } from "virtua";
import type { ChatMessage } from "../../lib/chat-types";
import { MessageItem } from "./MessageItem";
import { isNearBottom } from "./scroll";

interface MessageListProps {
  messages: ChatMessage[];
  modelName: string;
  /** How many items to render when there is no layout yet (server rendering and tests). */
  initialRenderCount?: number;
}

/** Virtualized list: only the messages near the viewport are mounted, however long the chat is. */
export function MessageList({ messages, modelName, initialRenderCount }: MessageListProps) {
  const listRef = useRef<VListHandle>(null);
  const followNewest = useRef(true);
  const lastText = messages[messages.length - 1]?.text;

  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll when a message is added or its text grows
  useEffect(() => {
    if (followNewest.current) {
      listRef.current?.scrollToIndex(messages.length - 1, { align: "end" });
    }
  }, [messages.length, lastText]);

  return (
    <VList
      ref={listRef}
      className="messages"
      ssrCount={initialRenderCount}
      onScroll={(offset) => {
        const list = listRef.current;
        if (!list) return;
        followNewest.current = isNearBottom(offset, list.viewportSize, list.scrollSize);
      }}
    >
      {messages.map((message) => (
        <MessageItem key={message.id} message={message} modelName={modelName} />
      ))}
    </VList>
  );
}
