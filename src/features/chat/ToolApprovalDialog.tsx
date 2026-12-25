import { createPortal } from "react-dom";
import { MASKED_ARGUMENT_TOOLS } from "../../lifecycle/tool-loop";
import { useAppStore } from "../../store/use-app-store";

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

/** Asks before a tool runs: the call as the model made it (masked) beside the real call. */
export function ToolApprovalDialog() {
  const approval = useAppStore((state) => state.pendingApproval);
  const answer = useAppStore((state) => state.answerApproval);
  if (!approval) return null;
  const goesOutside = MASKED_ARGUMENT_TOOLS.has(approval.name);

  return createPortal(
    <div className="overlay show" role="dialog" aria-modal="true" aria-label="Run this tool?">
      <div className="modal">
        <div className="modal-h">🔧 The model wants to run “{approval.name}”</div>
        <div className="modal-b">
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
          <button type="button" className="btn" onClick={() => answer(false)}>
            Deny
          </button>
          <button type="button" className="btn primary" onClick={() => answer(true)}>
            Allow
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
