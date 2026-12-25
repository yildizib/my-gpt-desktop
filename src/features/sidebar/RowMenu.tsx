import { useEffect, useRef, useState } from "react";

export interface MenuItem {
  label: string;
  onSelect?(): void;
  /** When set the item is off and the reason is shown under it. */
  disabledReason?: string | null;
  /** A list that replaces the menu while it is open (for "Move to"). */
  submenu?: MenuItem[];
}

interface RowMenuProps {
  label: string;
  items: MenuItem[];
  open: boolean;
  onOpenChange(open: boolean): void;
}

/** The "⋯" button of a row and the menu under it; a right click on the row opens it too. */
export function RowMenu({ label, items, open, onOpenChange }: RowMenuProps) {
  const host = useRef<HTMLDivElement>(null);
  const [submenu, setSubmenu] = useState<MenuItem[] | null>(null);

  useEffect(() => {
    if (!open) {
      setSubmenu(null);
      return;
    }
    const away = (event: MouseEvent) => {
      if (!host.current?.contains(event.target as Node)) onOpenChange(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, onOpenChange]);

  const select = (item: MenuItem) => {
    if (item.disabledReason) return;
    if (item.submenu) {
      setSubmenu(item.submenu);
      return;
    }
    onOpenChange(false);
    item.onSelect?.();
  };

  return (
    <div className="menu-host" ref={host}>
      <button
        type="button"
        className="icon-only"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        ⋯
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={label}>
          {submenu && (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => setSubmenu(null)}
            >
              ‹ Back
            </button>
          )}
          {(submenu ?? items).map((item) => (
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              key={item.label}
              aria-disabled={item.disabledReason ? true : undefined}
              title={item.disabledReason ?? undefined}
              onClick={() => select(item)}
            >
              {item.label}
              {item.submenu ? " ›" : ""}
              {item.disabledReason && <small className="menu-reason">{item.disabledReason}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
