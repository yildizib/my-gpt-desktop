import { useEffect, useRef, useState } from "react";

interface PlusMenuProps {
  onAttach(): void;
  onCompact(): void;
  /** Why Compact cannot run now, or null when it can. */
  compactBlocked: string | null;
}

/** The "+" button of the message box: attach files, or compact the chat (E27-C7). */
export function PlusMenu({ onAttach, onCompact, compactBlocked }: PlusMenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const pick = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <span className="plus" ref={root}>
      <button
        type="button"
        className="plus-btn"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Attach files or compact the chat"
        onClick={() => setOpen(!open)}
      >
        +
      </button>
      {open && (
        <div className="plus-menu" role="menu" aria-label="More actions">
          <button type="button" role="menuitem" onClick={() => pick(onAttach)}>
            <span className="plus-icon">📎</span> Attach files
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={compactBlocked !== null}
            title={compactBlocked ?? "Summarize the earlier messages now"}
            onClick={() => pick(onCompact)}
          >
            <span className="plus-icon">⇣</span> Compact
            {compactBlocked && <span className="plus-why">{compactBlocked}</span>}
          </button>
        </div>
      )}
    </span>
  );
}
