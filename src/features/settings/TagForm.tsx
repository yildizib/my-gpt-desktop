import { useState } from "react";
import type { Tag } from "../../lib/chat-types";
import { TagChip } from "../tags/TagChip";
import { FormField } from "./FormField";
import { FormShell } from "./FormShell";

function nameProblem(name: string, others: Tag[]): string | undefined {
  const wanted = name.trim();
  if (wanted === "") return "Enter a name.";
  const taken = others.some((tag) => tag.name.toLowerCase() === wanted.toLowerCase());
  return taken ? `There is already a tag named "${wanted}".` : undefined;
}

/** Adds or changes one tag. Nothing is saved before Save. */
export function TagForm({
  saved,
  others,
  startColor,
  onSave,
  onClose,
}: {
  /** `null` for a tag that is being added. */
  saved: Tag | null;
  /** The other tags, whose names are taken. */
  others: Tag[];
  startColor: string;
  /** Answers whether the tag was saved; if not, the form stays open. */
  onSave(name: string, color: string): Promise<boolean>;
  onClose(): void;
}) {
  const [name, setName] = useState(saved?.name ?? "");
  const [color, setColor] = useState(startColor);
  const [saving, setSaving] = useState(false);
  const problem = nameProblem(name, others);
  const dirty = name !== (saved?.name ?? "") || color !== startColor;
  const canSave = dirty && !problem && !saving;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    if (await onSave(name.trim(), color)) onClose();
    else setSaving(false);
  }

  return (
    <FormShell
      title={saved ? saved.name : "New tag"}
      dirty={dirty}
      testId="tag-form"
      onBack={onClose}
    >
      <fieldset className="form-part">
        <legend>Tag</legend>
        <div className="form-grid">
          <FormField label="Name" hint="Shown on the chats that have this tag." problem={problem}>
            {(control) => (
              <input
                {...control}
                placeholder="Work"
                maxLength={40}
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void save();
                }}
              />
            )}
          </FormField>
          <FormField label="Colour" hint="Click to choose another colour.">
            {(control) => (
              <input
                {...control}
                type="color"
                value={color}
                onChange={(event) => setColor(event.target.value)}
              />
            )}
          </FormField>
        </div>
        <div className="group-row">
          <span className="item-kind">Preview</span>
          <TagChip tag={{ id: "preview", name: name.trim() || "Work", color }} />
        </div>
      </fieldset>
      <div className="form-actions">
        <span className="sp" />
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!canSave}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
    </FormShell>
  );
}
