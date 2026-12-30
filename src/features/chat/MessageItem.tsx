import { memo, useMemo, useState } from "react";
import type { ChatMessage } from "../../lib/chat-types";
import { splitMasked, tokensIn } from "../../lifecycle/masked-text";
import { useAppStore } from "../../store/use-app-store";
import { formatSize } from "./attachment-size";
import { Markdown } from "./Markdown";
import { OutboundPanel } from "./OutboundPanel";

const NO_FILES: never[] = [];
const NO_ENTRIES: [string, string][] = []; // one stable value, so the selector does not change on every render

/** An answer longer than this is shown clipped until the user asks for all of it (E25-C6). */
export const CLIP_OVER = 20_000;
const CLIP_SHOWN = 3_000;

interface MessageItemProps {
  message: ChatMessage;
  modelName: string;
}

/** One message as drawn in the prototype: avatar, name, text, masked values and (for answers) a copy chip. */
export const MessageItem = memo(function MessageItem({ message, modelName }: MessageItemProps) {
  const isUser = message.role === "user";
  const entries = useAppStore((state) => state.vaultByChat[message.chatId] ?? NO_ENTRIES);
  const files = useAppStore((state) => state.attachmentsByChat[message.chatId] ?? NO_FILES);
  const sent = files.filter((item) => item.messageId === message.id);
  const [panelOpen, setPanelOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const clipped = !isUser && !message.streaming && !expanded && message.text.length > CLIP_OVER;
  const masked = useMemo(
    () => (message.streaming ? [] : tokensIn(message.text, entries)),
    [message.streaming, message.text, entries],
  );

  return (
    <div className="col msg-item">
      <div className={`msg ${message.role}`}>
        <div className="avatar">{isUser ? "You" : "AI"}</div>
        <div className="body">
          <div className="who">{isUser ? "You" : modelName}</div>
          {isUser ? (
            <div className="txt">
              {splitMasked(message.text, entries).map((part, index) =>
                part.token ? (
                  // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
                  <mark key={index} className="mk" title={`masked as ${part.token}`}>
                    {part.text}
                  </mark>
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: parts are positional and never reorder
                  <span key={index}>{part.text}</span>
                ),
              )}
              {sent.length > 0 && (
                <div className="attachments sent">
                  {sent.map((file) => (
                    <span key={file.id} className="chip" data-sent-file={file.name}>
                      <span className="chip-name">{file.name}</span>
                      <span className="chip-size">{formatSize(file.size)}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="txt answer">
              {clipped ? (
                <>
                  <pre className="clip-text">{message.text.slice(0, CLIP_SHOWN)}</pre>
                  <button type="button" className="chip" onClick={() => setExpanded(true)}>
                    Show all ({message.text.length - CLIP_SHOWN} more characters)
                  </button>
                </>
              ) : (
                <Markdown text={message.text} streaming={message.streaming} />
              )}
              {message.streaming && <span className="cursor" />}
            </div>
          )}
          {!message.streaming && (
            <div className="actions">
              {!isUser && (
                <button
                  type="button"
                  className="chip"
                  onClick={() => void navigator.clipboard.writeText(message.text)}
                >
                  ⧉ copy
                </button>
              )}
              {masked.length > 0 && (
                <button type="button" className="chip shield" onClick={() => setPanelOpen(true)}>
                  🛡 masked ({masked.length}) · what the model saw
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {panelOpen && (
        <OutboundPanel
          message={message}
          entries={entries}
          modelName={modelName}
          onClose={() => setPanelOpen(false)}
        />
      )}
    </div>
  );
});
