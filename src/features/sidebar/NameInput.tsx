import { useEffect, useRef, useState } from "react";

interface NameInputProps {
  label: string;
  initial?: string;
  onCommit(name: string): void;
  onCancel(): void;
}

/** A name typed in place: Enter keeps it, Escape or leaving the field drops it. */
export function NameInput({ label, initial = "", onCommit, onCancel }: NameInputProps) {
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initial);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  return (
    <input
      ref={field}
      className="name-input"
      aria-label={label}
      value={value}
      maxLength={100}
      onChange={(event) => setValue(event.target.value)}
      onBlur={onCancel}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onCommit(value.trim());
        } else if (event.key === "Escape") {
          event.stopPropagation();
          onCancel();
        }
      }}
    />
  );
}
