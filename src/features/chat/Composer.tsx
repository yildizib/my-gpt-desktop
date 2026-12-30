import { type KeyboardEvent as ReactKeyboardEvent, useRef, useState } from "react";
import { NO_MODEL } from "../../store/app-store";
import { useAppStore } from "../../store/use-app-store";
import { AttachmentChips } from "./AttachmentChips";
import { compactCommand, composerKeyAction, matchingCommands } from "./composer-keys";
import { ModelPicker } from "./ModelPicker";
import { PlusMenu } from "./PlusMenu";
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
  const box = useRef<HTMLTextAreaElement>(null);
  // the "/" command list (E27-C8): open while the text is a "/" word, until Esc closes it
  const [commandIndex, setCommandIndex] = useState(0);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const commands = dismissedFor === text ? [] : matchingCommands(text);
  const selected = Math.min(commandIndex, Math.max(commands.length - 1, 0));
  const compactingNow = useAppStore((state) => state.compactingByChat[chatId] !== undefined);
  const compactBlocked = noModel
    ? "No model available"
    : streaming
      ? "Wait until the answer is done"
      : compactingNow
        ? "The chat is compacting"
        : null;

  function pickCommand(index: number) {
    const command = commands[index];
    if (!command) return;
    setText(`${command.name} `);
    setCommandIndex(0);
    box.current?.focus();
  }

  /** Handles a key while the command list is open; true when the key was used. */
  function commandKey(event: ReactKeyboardEvent<HTMLTextAreaElement>): boolean {
    if (commands.length === 0 || event.nativeEvent.isComposing) return false;
    const move = (step: number) =>
      setCommandIndex((selected + step + commands.length) % commands.length);
    if (event.key === "ArrowDown") move(1);
    else if (event.key === "ArrowUp") move(-1);
    else if (event.key === "Escape") setDismissedFor(text);
    else if (event.key === "Tab" && !event.shiftKey) pickCommand(selected);
    // Enter on a whole command runs it; on a part of one it completes the name
    else if (event.key === "Enter" && !event.shiftKey && commands[selected]?.name !== text)
      pickCommand(selected);
    else return false;
    event.preventDefault();
    return true;
  }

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
          {commands.length > 0 && (
            <div className="commands" role="listbox" aria-label="Commands">
              {commands.map((command, index) => (
                <div
                  key={command.name}
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === selected}
                  className={index === selected ? "command active" : "command"}
                  onMouseDown={(event) => {
                    event.preventDefault(); // keep the focus in the box
                    pickCommand(index);
                  }}
                >
                  <span className="command-name">{command.name}</span>
                  <span className="command-hint">{command.hint}</span>
                </div>
              ))}
            </div>
          )}
          <textarea
            ref={box}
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
              if (commandKey(event)) return;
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
            <PlusMenu
              onAttach={() => fileInput.current?.click()}
              onCompact={() => void compactNow(chatId)}
              compactBlocked={compactBlocked}
            />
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
