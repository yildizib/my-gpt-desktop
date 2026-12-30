import { Fragment, useId, useState } from "react";

export interface SelectItem {
  id: string;
  title: string;
  /** Shown but cannot be chosen. */
  disabled?: boolean;
  /** A heading shown above the first item of each run of items with the same group. */
  group?: string;
}

/**
 * A select you can type into. The list filters by title while you type, the arrow keys move,
 * Enter chooses, Escape closes. The text box always shows the chosen title when it is closed.
 */
export function SearchableSelect({
  id,
  label,
  items,
  value,
  onChange,
  onBlur,
  onInput,
  inputLabel,
  variant,
}: {
  id: string;
  label: string;
  items: SelectItem[];
  value: string;
  onChange(id: string): void;
  onBlur?(): void;
  onInput?(): void;
  /** The accessible name of the text box, when no <label> points at it. */
  inputLabel?: string;
  /** "pill": a compact rounded box whose list opens upwards (the composer). */
  variant?: "pill";
}) {
  const listId = useId();
  const chosen = items.find((item) => item.id === value);
  const [open, setOpen] = useState(false);
  // null: the list is not being searched, so it shows everything
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const needle = (query ?? "").trim().toLowerCase();
  const shown = needle ? items.filter((item) => item.title.toLowerCase().includes(needle)) : items;

  function show() {
    if (open) return;
    setOpen(true);
    setActive(
      Math.max(
        0,
        items.findIndex((item) => item.id === value),
      ),
    );
  }

  function close() {
    setOpen(false);
    setQuery(null);
  }

  function choose(item: SelectItem | undefined) {
    if (!item || item.disabled) return;
    onChange(item.id);
    close();
  }

  function move(step: 1 | -1) {
    if (shown.length === 0) return;
    let next = active;
    for (let tries = 0; tries < shown.length; tries++) {
      next = (next + step + shown.length) % shown.length;
      if (!shown[next]?.disabled) break;
    }
    setActive(next);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) show();
      else move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      choose(shown[active] ?? shown.find((item) => !item.disabled));
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  return (
    <div className={variant === "pill" ? "combo pill up" : "combo"}>
      <input
        id={id}
        role="combobox"
        aria-label={inputLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && shown[active] ? `${listId}-${shown[active].id}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        value={query ?? chosen?.title ?? ""}
        onFocus={(event) => event.target.select()}
        onClick={show}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
          onInput?.();
        }}
        onKeyDown={onKeyDown}
        onBlur={() => {
          close();
          onBlur?.();
        }}
      />
      <span className="combo-caret" aria-hidden="true">
        ▾
      </span>
      {open && (
        <div className="combo-list" id={listId} role="listbox" aria-label={label}>
          {shown.length === 0 && <div className="combo-empty">No match</div>}
          {shown.map((item, index) => (
            <Fragment key={item.id}>
              {item.group && item.group !== shown[index - 1]?.group && (
                <div className="combo-group" role="presentation">
                  {item.group}
                </div>
              )}
              {/* biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard works from the text box */}
              <div
                id={`${listId}-${item.id}`}
                role="option"
                tabIndex={-1}
                aria-selected={item.id === value}
                aria-disabled={item.disabled ? "true" : undefined}
                className={`combo-option${index === active ? " active" : ""}${
                  item.id === value ? " chosen" : ""
                }`}
                onMouseEnter={() => !item.disabled && setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(item)}
              >
                {item.title}
              </div>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
