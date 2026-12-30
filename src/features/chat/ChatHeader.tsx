import { useMemo, useState } from "react";
import { isLocalModel } from "../../lib/local-models";
import { withSegments } from "../../lifecycle/compaction";
import { contextUse, formatTokens } from "../../lifecycle/context-budget";
import { useAppStore } from "../../store/use-app-store";
import { ChatTags } from "../tags/ChatTags";

/** Header of the open chat: the title (click to rename) and the delete button. */
export function ChatHeader() {
  const chat = useAppStore((state) => state.chats.find((item) => item.id === state.activeChatId));
  const renameChat = useAppStore((state) => state.renameChat);
  const deleteChat = useAppStore((state) => state.deleteChat);
  const openExport = useAppStore((state) => state.openExport);
  const compactNow = useAppStore((state) => state.compactNow);
  const messages = useAppStore((state) =>
    state.activeChatId ? state.messagesByChat[state.activeChatId] : undefined,
  );
  const summaries = useAppStore((state) =>
    state.activeChatId ? state.summariesByChat[state.activeChatId] : undefined,
  );
  const busy = useAppStore(
    (state) => state.activeChatId !== null && state.answeringChatIds.includes(state.activeChatId),
  );
  const [draft, setDraft] = useState<string | null>(null);
  const model = chat?.model ?? "";
  const use = useMemo(() => {
    const sent = withSegments(
      summaries ?? [],
      (messages ?? []).filter((message) => message.id > 0 || message.text !== ""),
    );
    return contextUse(
      sent.map((message) => ({ role: message.role, content: message.text })),
      model,
    );
  }, [messages, summaries, model]);

  if (!chat) return <div className="head" />;
  const chatId = chat.id;

  function finish(save: boolean) {
    if (save && draft !== null && draft.trim() !== "" && draft.trim() !== chat?.title) {
      void renameChat(chatId, draft);
    }
    setDraft(null);
  }

  return (
    <div className="head">
      {isLocalModel(chat.model) && (
        <span
          className="badge ok"
          title="Answered by the local model. Nothing leaves this computer."
        >
          🏠 Local only
        </span>
      )}
      {draft === null ? (
        <h1>
          <button
            type="button"
            className="title-btn"
            title="Rename chat"
            onClick={() => setDraft(chat.title)}
          >
            {chat.title}
          </button>
        </h1>
      ) : (
        <input
          className="title-input"
          aria-label="Chat title"
          // biome-ignore lint/a11y/noAutofocus: the field replaces the title the user just clicked
          autoFocus
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(event) => {
            if (event.key === "Enter") finish(true);
            if (event.key === "Escape") finish(false);
          }}
        />
      )}
      <ChatTags chatId={chatId} />
      {(messages?.length ?? 0) > 0 && (
        <span
          className={`ctx-use ${use.needsCompaction ? "warn" : ""}`}
          title="How much of the model's context this chat uses (an estimate)"
        >
          {formatTokens(use.tokens)} / {formatTokens(use.limit)}
        </span>
      )}
      {(messages?.length ?? 0) > 6 && (
        <button
          type="button"
          className="btn ghost small"
          disabled={busy}
          title="Summarize the older messages now"
          onClick={() => void compactNow(chatId)}
        >
          Compact now
        </button>
      )}
      <button
        type="button"
        className="icon-btn"
        aria-label="Export chat"
        title="Export chat"
        onClick={() => openExport({ kind: "chat", id: chatId })}
      >
        ⤓
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Delete chat"
        title="Delete chat"
        onClick={() => void deleteChat(chatId)}
      >
        🗑
      </button>
    </div>
  );
}
