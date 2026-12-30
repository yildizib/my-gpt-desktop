import { useAppStore } from "../../store/use-app-store";
import { formatSize } from "./attachment-size";

const NO_FILES: never[] = [];

/** The files waiting to be sent, each removable, and why the last files were refused. */
export function AttachmentChips({ chatId }: { chatId: string }) {
  const all = useAppStore((state) => state.attachmentsByChat[chatId] ?? NO_FILES);
  const files = all.filter((item) => item.messageId === null);
  const errors: string[] = useAppStore((state) => state.attachmentErrorsByChat[chatId] ?? NO_FILES);
  const removeAttachment = useAppStore((state) => state.removeAttachment);
  const clearErrors = useAppStore((state) => state.clearAttachmentErrors);
  if (files.length === 0 && errors.length === 0) return null;

  return (
    <div className="attachments">
      {files.map((file) => (
        <span key={file.id} className="chip" data-attachment={file.name}>
          <span className="chip-name">{file.name}</span>
          <span className="chip-size">{formatSize(file.size)}</span>
          <button
            type="button"
            className="chip-x"
            aria-label={`Remove ${file.name}`}
            onClick={() => void removeAttachment(file.id)}
          >
            ×
          </button>
        </span>
      ))}
      {errors.map((reason) => (
        <span key={reason} className="chip chip-error" role="alert">
          {reason}
          <button
            type="button"
            className="chip-x"
            aria-label="Dismiss"
            onClick={() => clearErrors(chatId)}
          >
            ×
          </button>
        </span>
      ))}
    </div>
  );
}
