import { useRef, useState } from "react";
import { NO_MODEL } from "../../store/app-store";
import { useAppStore } from "../../store/use-app-store";
import { AttachmentChips } from "./AttachmentChips";
import { compactCommand, composerKeyAction } from "./composer-keys";
import { ModelPicker } from "./ModelPicker";
import { ProjectPicker } from "./ProjectPicker";
import { UsageInfo } from "./UsageInfo";

interface ComposerProps {
  chatId: string;
  modelName: string;
  streaming: boolean;
  onSend(text: string): void;
  onStop(): void;
}

export function Composer({ chatId, modelName, streaming, onSend, onStop }: ComposerProps) {
  // kept with the chat, so it is still there after a look at another one
  const text = useAppStore((state) => state.draftTexts[chatId] ?? "");
  const setDraftText = useAppStore((state) => state.setDraftText);
  const setText = (value: string) => setDraftText(chatId, value);
  const maskingEnabled = useAppStore((state) => state.maskingEnabled);
  const noModel = modelName === NO_MODEL;
  const addFiles = useAppStore((state) => state.addFiles);
  const reviewFiles = useAppStore((state) => state.reviewFiles);
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const setMaskingEnabled = useAppStore((state) => state.setMaskingEnabled);
  const compactNow = useAppStore((state) => state.compactNow);
  const compactNote = useAppStore((state) => state.compactNotes[chatId]);

  async function send() {
    // `/compact [instructions]` compacts the chat and sends nothing to the model as a message
    const command = compactCommand(text);
    if (command !== null && !noModel) {
      setText("");
      await compactNow(chatId, command);
      return;
    }
    if (noModel || streaming || text.trim() === "") return;
    // the waiting files are checked first; on Cancel the message and the files stay in the box
    if ((await reviewFiles(chatId)) === "cancel") return;
    onSend(text);
    setText("");
  }

  return (
    <div className="composer">
      <div className="col">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target for files, the button next to it does the same by keyboard */}
        <div
          className={dragging ? "box dragging" : "box"}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            if (event.dataTransfer.files.length === 0) return;
            event.preventDefault();
            setDragging(false);
            void addFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <AttachmentChips chatId={chatId} />
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            aria-label="Choose files"
            onChange={(event) => {
              void addFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <textarea
            rows={1}
            value={text}
            disabled={noModel}
            placeholder={
              noModel
                ? "No model available. Sign in or save a key in Settings, or switch on the local model."
                : `Message ${modelName}…`
            }
            aria-label="Message"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              const action = composerKeyAction({
                key: event.key,
                shiftKey: event.shiftKey,
                isComposing: event.nativeEvent.isComposing,
              });
              if (action === "send") {
                event.preventDefault();
                void send();
              }
            }}
          />
          <div className="box-row">
            <button
              type="button"
              className="attach-btn"
              aria-label="Attach files"
              title="Attach files"
              onClick={() => fileInput.current?.click()}
            >
              📎
            </button>
            <ModelPicker />
            <ProjectPicker />
            <span className="sp" />
            {streaming && compactCommand(text) === null ? (
              <button type="button" className="send stop" onClick={onStop}>
                ■ Stop
              </button>
            ) : (
              <button
                type="button"
                className="send"
                onClick={() => void send()}
                disabled={noModel || text.trim() === ""}
              >
                Send ➤
              </button>
            )}
          </div>
        </div>
        {compactNote && (
          <div className="compact-note" role="status">
            {compactNote}
          </div>
        )}
        <div className="strip">
          <button
            type="button"
            role="switch"
            aria-checked={maskingEnabled}
            aria-label="Toggle masking"
            title="Toggle masking"
            className={maskingEnabled ? "switch on" : "switch"}
            onClick={() => setMaskingEnabled(!maskingEnabled)}
          />
          {maskingEnabled ? (
            <>
              <span className="on">🛡 masking on</span>
              <span>· sensitive values are masked before sending</span>
            </>
          ) : (
            <>
              <span className="off">⚠ masking off</span>
              <span>· messages are sent as typed</span>
            </>
          )}
          <UsageInfo chatId={chatId} model={modelName} />
        </div>
      </div>
    </div>
  );
}
