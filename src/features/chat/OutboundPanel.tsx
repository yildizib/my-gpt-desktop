import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ChatMessage } from "../../lib/chat-types";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import type { VaultEntries } from "../../lifecycle/masked-text";
import { kindOf, maskText, splitMasked, tokensIn } from "../../lifecycle/masked-text";

interface OutboundPanelProps {
  message: ChatMessage;
  entries: VaultEntries;
  modelName: string;
  onClose(): void;
}

/** The sent text of a user message comes from the saved request; other text is masked on the fly. */
async function sentTextOf(message: ChatMessage, entries: VaultEntries): Promise<string> {
  if (message.role === "user") {
    try {
      const saved = await tauriChatApi.outboundSnapshot(message.id);
      const messages = saved
        ? (JSON.parse(saved) as { messages: { role: string; content: string }[] }).messages
        : [];
      const sent = [...messages].reverse().find((item) => item.role === "user");
      if (sent) return sent.content;
    } catch {
      // fall back to masking the text again
    }
  }
  return maskText(message.text, entries);
}

/** "What the model saw": the text on screen, the text that was sent and the placeholder table. */
export function OutboundPanel({ message, entries, modelName, onClose }: OutboundPanelProps) {
  const [sent, setSent] = useState<string | null>(null);
  const [hideValues, setHideValues] = useState(false);
  const rows = tokensIn(message.text, entries);

  useEffect(() => {
    let current = true;
    void sentTextOf(message, entries).then((text) => current && setSent(text));
    return () => {
      current = false;
    };
  }, [message, entries]);

  // drawn on the page itself: the message list moves its rows with transforms, which would trap a fixed overlay
  return createPortal(
    <div className="overlay show" role="dialog" aria-modal="true" aria-label="What the model saw">
      <div className="modal">
        <div className="modal-h">
          🛡 What the model saw
          <span className="sp" />
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-b">
          <div className="cols2">
            <div>
              <h4>On your screen</h4>
              <div className="codebox" data-testid="screen-text">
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
              </div>
            </div>
            <div>
              <h4>Sent to {modelName}</h4>
              <div className="codebox" data-testid="sent-text">
                {sent ?? "…"}
              </div>
            </div>
          </div>
          <table className="map">
            <thead>
              <tr>
                <th>Placeholder</th>
                <th>Real value</th>
                <th>Kind</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([token, value]) => (
                <tr key={token}>
                  <td>{token}</td>
                  <td className={hideValues ? "blur" : ""} data-testid="real-value">
                    {value}
                  </td>
                  <td>{kindOf(token)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="modal-note">
            Real values never leave this machine; the placeholder is swapped back when the answer is
            shown.
          </p>
        </div>
        <div className="modal-f">
          <label className="switch-row">
            <button
              type="button"
              role="switch"
              aria-checked={hideValues}
              aria-label="Hide real values"
              className={hideValues ? "switch on" : "switch"}
              onClick={() => setHideValues(!hideValues)}
            />
            Hide real values
          </label>
          <span className="sp" />
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
