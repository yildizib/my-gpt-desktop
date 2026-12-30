import { useState } from "react";
import { createPortal } from "react-dom";
import { useAppStore } from "../../store/use-app-store";

/** Stops a send that carries private values: lists what was found per file and lets the user choose. */
export function SensitiveDialog() {
  const review = useAppStore((state) =>
    state.activeChatId ? state.reviewByChat[state.activeChatId] : undefined,
  );
  const answer = useAppStore((state) => state.answerReview);
  const [shown, setShown] = useState(false);
  if (!review) return null;

  if (review.phase === "scanning") {
    return createPortal(
      <div className="overlay show" role="dialog" aria-modal="true" aria-label="Checking the files">
        <div className="modal">
          <div className="modal-h">🛡 Checking the files for private values</div>
          <div className="modal-b">
            <p className="modal-note">
              {review.progress && review.progress.total > 0
                ? `Part ${review.progress.done} of ${review.progress.total}. `
                : ""}
              The check runs on this computer; nothing is sent.
            </p>
          </div>
          <div className="modal-f">
            <span className="sp" />
            <button type="button" className="btn" onClick={() => answer("cancel")}>
              Cancel
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="overlay show" role="dialog" aria-modal="true" aria-label="Private values found">
      <div className="modal">
        <div className="modal-h">🛡 Private values in your files</div>
        <div className="modal-b">
          {review.files.map((file) => (
            <div key={file.name} className="review-file" data-review-file={file.name}>
              <h4>{file.name}</h4>
              {file.byKind.length > 0 && (
                <ul>
                  {file.byKind.map((entry) => (
                    <li key={entry.kind}>
                      {entry.kind}: {entry.count}
                    </li>
                  ))}
                </ul>
              )}
              {shown && file.findings.length > 0 && (
                <div className="codebox" data-testid="review-values">
                  {file.findings.map((finding) => finding.text).join("\n")}
                </div>
              )}
              {file.note && <p className="modal-note">{file.note}</p>}
            </div>
          ))}
          <button type="button" className="link-btn" onClick={() => setShown(!shown)}>
            {shown ? "Hide values" : "Show values"}
          </button>
        </div>
        <div className="modal-f">
          <span className="sp" />
          <button type="button" className="btn" onClick={() => answer("cancel")}>
            Cancel
          </button>
          <button
            type="button"
            className={review.canMask ? "btn" : "btn primary"}
            onClick={() => answer("send")}
          >
            Send
          </button>
          {review.canMask && (
            <button type="button" className="btn primary" onClick={() => answer("mask")}>
              Mask and send
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
