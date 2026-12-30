import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MASKED_ARGUMENT_TOOLS } from "../../lifecycle/tool-loop";
import type { ToolApproval } from "../../store/app-store";
import { useAppStore } from "../../store/use-app-store";

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

/** How long the buttons rest when a call appears: a click meant for something else must not allow it. */
const REST_MS = 400;

/** Asks before a tool runs, one call at a time; the calls of other chats wait in line. */
export function ToolApprovalDialog() {
  const approval = useAppStore((state) => state.pendingApproval);
  // the check of files is open: the call waits until that dialog is answered
  const checkingFiles = useAppStore(
    (state) => state.activeChatId !== null && state.activeChatId in state.reviewByChat,
  );
  if (!approval || checkingFiles) return null;
  return <ApprovalDialog key={approval.id} approval={approval} />;
}

/** One call as the model made it (masked) beside the real call. */
function ApprovalDialog({ approval }: { approval: ToolApproval }) {
  const answer = useAppStore((state) => state.answerApproval);
  const chatTitle = useAppStore(
    (state) => state.chats.find((chat) => chat.id === approval.chatId)?.title ?? "",
  );
  const waiting = useAppStore((state) => state.approvals.length - 1);
  const [resting, setResting] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setResting(false), REST_MS);
    return () => clearTimeout(timer);
  }, []);
  const goesOutside = MASKED_ARGUMENT_TOOLS.has(approval.name);

  return createPortal(
    <div className="overlay show" role="dialog" aria-modal="true" aria-label="Run this tool?">
      <div className="modal">
        <div className="modal-h">🔧 The model wants to run “{approval.name}”</div>
        <div className="modal-b">
          <p className="modal-note" data-testid="tool-chat">
            Chat: <b>{chatTitle}</b>
            {waiting > 0 && ` · ${waiting} more waiting`}
          </p>
          <div className="cols2">
            <div>
              <h4>What the model asked for</h4>
              <div className="codebox" data-testid="tool-masked-arguments">
                {pretty(approval.maskedArguments)}
              </div>
            </div>
            <div>
              <h4>
                {goesOutside
                  ? "What will be sent to the web (placeholders stay)"
                  : "What will run on this computer"}
              </h4>
              <div className="codebox" data-testid="tool-real-arguments">
                {pretty(approval.realArguments)}
              </div>
            </div>
          </div>
          <p className="modal-note">Nothing runs until you allow it.</p>
        </div>
        <div className="modal-f">
          <span className="sp" />
          <button
            type="button"
            className="btn"
            disabled={resting}
            onClick={() => answer(false, approval.id)}
          >
            Deny
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={resting}
            onClick={() => answer(true, approval.id)}
          >
            Allow
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
