import type { ChatMessage } from "../../lib/chat-types";
import { Markdown } from "./Markdown";

interface MessageItemProps {
  message: ChatMessage;
  modelName: string;
}

/** One message as drawn in the prototype: avatar, name, text and (for answers) a copy chip. */
export function MessageItem({ message, modelName }: MessageItemProps) {
  const isUser = message.role === "user";
  return (
    <div className="col msg-item">
      <div className={`msg ${message.role}`}>
        <div className="avatar">{isUser ? "You" : "AI"}</div>
        <div className="body">
          <div className="who">{isUser ? "You" : modelName}</div>
          {isUser ? (
            <div className="txt">{message.text}</div>
          ) : (
            <div className="txt answer">
              <Markdown text={message.text} />
              {message.streaming && <span className="cursor" />}
            </div>
          )}
          {!isUser && !message.streaming && (
            <div className="actions">
              <button
                type="button"
                className="chip"
                onClick={() => void navigator.clipboard.writeText(message.text)}
              >
                ⧉ copy
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
