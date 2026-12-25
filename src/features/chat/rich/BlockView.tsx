import { createContext, type ReactNode, useContext, useState } from "react";

/** True while the answer is still arriving: a block is not drawn before it is complete. */
export const StreamingContext = createContext(false);

type Mode = "code" | "preview";

/**
 * One block of an answer with a "Code" and a "Preview" view and a copy button. Blocks that cannot
 * be drawn only show the code. Preview is the first view once the answer is complete.
 */
export function BlockView({
  label,
  code,
  preview,
  children,
}: {
  label: string;
  code: string;
  /** What "Preview" shows; leave out for a block that is only code. */
  preview?: ReactNode;
  /** The code, already highlighted. */
  children: ReactNode;
}) {
  const streaming = useContext(StreamingContext);
  const [chosen, setChosen] = useState<Mode | null>(null);
  const [copied, setCopied] = useState(false);
  const canPreview = preview !== undefined;
  const mode: Mode = canPreview && !streaming ? (chosen ?? "preview") : "code";

  async function copy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="block" data-testid="block" data-label={label} data-mode={mode}>
      <div className="block-h">
        <span className="block-label">{label}</span>
        <span className="sp" />
        {canPreview && (
          <span className="seg">
            {(["code", "preview"] as const).map((view) => (
              <button
                key={view}
                type="button"
                className={mode === view ? "on" : ""}
                aria-pressed={mode === view}
                disabled={streaming}
                onClick={() => setChosen(view)}
              >
                {view === "code" ? "Code" : "Preview"}
              </button>
            ))}
          </span>
        )}
        <button type="button" className="chip" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {mode === "preview" ? (
        <div className="block-preview">{preview}</div>
      ) : (
        <pre className="block-code">{children}</pre>
      )}
    </div>
  );
}
