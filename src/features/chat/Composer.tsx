import { useState } from "react";
import { NO_MODEL } from "../../store/app-store";
import { useAppStore } from "../../store/use-app-store";
import { composerKeyAction } from "./composer-keys";
import { ModelPicker } from "./ModelPicker";
import { ProjectPicker } from "./ProjectPicker";

interface ComposerProps {
  modelName: string;
  streaming: boolean;
  onSend(text: string): void;
  onStop(): void;
}

export function Composer({ modelName, streaming, onSend, onStop }: ComposerProps) {
  const [text, setText] = useState("");
  const maskingEnabled = useAppStore((state) => state.maskingEnabled);
  const noModel = modelName === NO_MODEL;
  const setMaskingEnabled = useAppStore((state) => state.setMaskingEnabled);

  function send() {
    if (noModel || streaming || text.trim() === "") return;
    onSend(text);
    setText("");
  }

  return (
    <div className="composer">
      <div className="col">
        <div className="box">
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
                send();
              }
            }}
          />
          <div className="box-row">
            <ModelPicker />
            <ProjectPicker />
            <span className="sp" />
            {streaming ? (
              <button type="button" className="send stop" onClick={onStop}>
                ■ Stop
              </button>
            ) : (
              <button
                type="button"
                className="send"
                onClick={send}
                disabled={noModel || text.trim() === ""}
              >
                Send ➤
              </button>
            )}
          </div>
        </div>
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
        </div>
      </div>
    </div>
  );
}
