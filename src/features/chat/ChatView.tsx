import { useEffect } from "react";
import { appStore, useAppStore } from "../../store/use-app-store";
import { Composer } from "./Composer";
import { EmptyChat } from "./EmptyChat";
import { MessageList } from "./MessageList";

const NO_MESSAGES: never[] = [];

// the actions never change; taking them here keeps this view still while other chats are answered
const {
  loadMessages,
  loadOlder,
  loadVault,
  sendMessage,
  sendWithReview,
  stopCompacting,
  stopStreaming,
  trimMessages,
} = appStore.getState();

export function ChatView() {
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const messages = useAppStore((state) =>
    state.activeChatId ? (state.messagesByChat[state.activeChatId] ?? NO_MESSAGES) : NO_MESSAGES,
  );
  const summaries = useAppStore((state) =>
    state.activeChatId ? state.summariesByChat[state.activeChatId] : undefined,
  );
  const compactions = useAppStore((state) =>
    state.activeChatId ? state.compactionsByChat[state.activeChatId] : undefined,
  );
  const compacting = useAppStore((state) =>
    state.activeChatId ? state.compactingByChat[state.activeChatId] : undefined,
  );
  const hasOlder = useAppStore((state) =>
    state.activeChatId ? (state.hasOlderByChat[state.activeChatId] ?? false) : false,
  );
  const streaming = useAppStore(
    (state) => state.activeChatId !== null && state.answeringChatIds.includes(state.activeChatId),
  );
  const chatId = chat?.id;

  useEffect(() => {
    if (chatId) {
      void loadMessages(chatId);
      void loadVault(chatId);
    }
  }, [chatId]);

  if (!chat) return <div className="placeholder" />;

  return (
    <>
      {messages.length === 0 ? (
        <EmptyChat key={`empty-${chat.id}`} onPick={(prompt) => void sendWithReview(prompt)} />
      ) : (
        <MessageList
          key={`list-${chat.id}`}
          messages={messages}
          modelName={chat.model}
          summaries={summaries}
          hasOlder={hasOlder}
          onLoadOlder={() => void loadOlder(chat.id)}
          onTrim={() => trimMessages(chat.id)}
          compactions={compactions}
          compacting={compacting}
          onStopCompacting={() => stopCompacting(chat.id)}
        />
      )}
      <Composer
        key={chat.id}
        chatId={chat.id}
        modelName={chat.model}
        streaming={streaming}
        onSend={(text) => void sendMessage(text, chat.id)}
        onStop={() => stopStreaming(chat.id)}
      />
    </>
  );
}
