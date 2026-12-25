import { useEffect } from "react";
import { useAppStore } from "../../store/use-app-store";
import { Composer } from "./Composer";
import { EmptyChat } from "./EmptyChat";
import { MessageList } from "./MessageList";

const NO_MESSAGES: never[] = [];

export function ChatView() {
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const messages = useAppStore((state) =>
    state.activeChatId ? (state.messagesByChat[state.activeChatId] ?? NO_MESSAGES) : NO_MESSAGES,
  );
  const streaming = useAppStore((state) => state.streamingChatId !== null);
  const { loadMessages, loadVault, sendMessage, sendWithReview, stopStreaming } = useAppStore(
    (state) => state,
  );
  const chatId = chat?.id;

  useEffect(() => {
    if (chatId) {
      void loadMessages(chatId);
      void loadVault(chatId);
    }
  }, [chatId, loadMessages, loadVault]);

  if (!chat) return <div className="placeholder" />;

  return (
    <>
      {messages.length === 0 ? (
        <EmptyChat key={`empty-${chat.id}`} onPick={(prompt) => void sendWithReview(prompt)} />
      ) : (
        <MessageList key={`list-${chat.id}`} messages={messages} modelName={chat.model} />
      )}
      <Composer
        key={chat.id}
        modelName={chat.model}
        streaming={streaming}
        onSend={(text) => void sendMessage(text)}
        onStop={stopStreaming}
      />
    </>
  );
}
