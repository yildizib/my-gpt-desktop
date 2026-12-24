import { useState } from "react";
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

  function send() {
    if (streaming || text.trim() === "") return;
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
            placeholder={`Message ${modelName}…`}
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
              <button type="button" className="send" onClick={send} disabled={text.trim() === ""}>
                Send ➤
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
