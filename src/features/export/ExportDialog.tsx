import { useState } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_EXPORT, type ExportFormat } from "../../lifecycle/export-chat";
import { useAppStore } from "../../store/use-app-store";

/** Chooses what goes into an export of a chat, a folder or a project, then saves it. */
export function ExportDialog() {
  const target = useAppStore((state) => state.exportTarget);
  const progress = useAppStore((state) => state.exportProgress);
  const close = useAppStore((state) => state.closeExport);
  const exportChat = useAppStore((state) => state.exportChat);
  const exportPlace = useAppStore((state) => state.exportPlace);
  const [masked, setMasked] = useState(DEFAULT_EXPORT.masked);
  const [includeFiles, setIncludeFiles] = useState(DEFAULT_EXPORT.includeFiles);
  const [format, setFormat] = useState<ExportFormat>(DEFAULT_EXPORT.format);
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!target) return null;
  const exportTarget = target;

  const needsAgreement = !masked && !understood;

  function choose(nextMasked: boolean) {
    setMasked(nextMasked);
    setUnderstood(false);
  }

  async function run() {
    setBusy(true);
    const options = { format, masked, includeFiles };
    const result =
      exportTarget.kind === "chat"
        ? await exportChat(exportTarget.id, options)
        : await exportPlace({ kind: exportTarget.kind, id: exportTarget.id }, options);
    setBusy(false);
    if (result === "saved") close();
  }

  return createPortal(
    <div className="overlay show" role="dialog" aria-modal="true" aria-label="Export">
      <div className="modal">
        <div className="modal-h">Export {exportTarget.kind}</div>
        <div className="modal-b">
          <fieldset className="export-choice">
            <legend>Content</legend>
            <label>
              <input
                type="radio"
                name="export-mode"
                checked={masked}
                onChange={() => choose(true)}
              />{" "}
              Masked (recommended): placeholders instead of private values, no original files
            </label>
            <label>
              <input
                type="radio"
                name="export-mode"
                checked={!masked}
                onChange={() => choose(false)}
              />{" "}
              Raw: real values and original files
            </label>
          </fieldset>
          {!masked && (
            <div className="modal-note" role="alert">
              A raw export contains your real private values and the original files. Keep it safe.
              <label>
                <input
                  type="checkbox"
                  checked={understood}
                  onChange={(event) => setUnderstood(event.target.checked)}
                />{" "}
                I understand
              </label>
            </div>
          )}
          <label>
            <input
              type="checkbox"
              checked={includeFiles}
              onChange={(event) => setIncludeFiles(event.target.checked)}
            />{" "}
            Include files
          </label>
          {exportTarget.kind === "chat" && (
            <label>
              Format{" "}
              <select
                value={format}
                onChange={(event) => setFormat(event.target.value as ExportFormat)}
              >
                <option value="markdown">Markdown</option>
                <option value="json">JSON</option>
              </select>
            </label>
          )}
          {progress && (
            <p className="modal-note" role="status">
              Exporting {progress.done} of {progress.total} chats…
            </p>
          )}
        </div>
        <div className="modal-f">
          <span className="sp" />
          <button type="button" className="btn" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={busy || needsAgreement}
            onClick={() => void run()}
          >
            Export
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
