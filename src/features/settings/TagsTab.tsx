import { useState } from "react";
import type { Tag } from "../../lib/chat-types";
import { useAppStore } from "../../store/use-app-store";
import { nextTagColor } from "../tags/palette";
import { TagChip } from "../tags/TagChip";
import { ConfirmDialog } from "./ConfirmDialog";
import { TagForm } from "./TagForm";

const chatCount = (count: number) => (count === 1 ? "1 chat" : `${count} chats`);

/** The list of all tags: add, change or delete them (a deleted tag leaves every chat). */
export function TagsTab() {
  const { tags, chatTags, createTag, updateTag, deleteTag } = useAppStore((state) => state);
  /** The tag in the form, "new" for one that is being added, or null for the list. */
  const [openTag, setOpenTag] = useState<Tag | "new" | null>(null);
  const [deleting, setDeleting] = useState<Tag | null>(null);
  const countOf = (tag: Tag) => chatTags.filter((link) => link.tagId === tag.id).length;

  if (openTag !== null) {
    const saved = openTag === "new" ? null : openTag;
    return (
      <TagForm
        saved={saved}
        others={tags.filter((tag) => tag.id !== saved?.id)}
        startColor={saved?.color ?? nextTagColor(tags.length)}
        onSave={(name, color) =>
          saved ? updateTag(saved.id, name, color) : createTag(name, color)
        }
        onClose={() => setOpenTag(null)}
      />
    );
  }

  return (
    <>
      <h2>Tags</h2>
      <div className="list-head">
        <p className="sub">A tag is a coloured label for chats. A chat can have more than one.</p>
        <button type="button" className="btn primary" onClick={() => setOpenTag("new")}>
          Add tag
        </button>
      </div>
      {tags.length === 0 ? (
        <div className="card">
          <p>No tags yet. Add one here or from the top of a chat.</p>
        </div>
      ) : (
        <div className="items">
          {tags.map((tag) => (
            <div className="item" key={tag.id} data-testid="tag-row">
              <div className="item-body tag-body">
                <TagChip tag={tag} />
                <span className="item-kind">{chatCount(countOf(tag))}</span>
              </div>
              <button
                type="button"
                className="btn"
                aria-label={`Edit ${tag.name}`}
                onClick={() => setOpenTag(tag)}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn danger"
                aria-label={`Delete tag ${tag.name}`}
                onClick={() => setDeleting(tag)}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this tag?"
          text={`“${deleting.name}” is taken off ${chatCount(countOf(deleting))}. The chats stay.`}
          confirmLabel="Delete tag"
          cancelLabel="Cancel"
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            void deleteTag(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}
