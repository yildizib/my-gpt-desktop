import { useState } from "react";
import type { Tag } from "../../lib/chat-types";
import { useAppStore } from "../../store/use-app-store";
import { nextTagColor } from "../tags/palette";

function TagRow({ tag, count }: { tag: Tag; count: number }) {
  const { updateTag, deleteTag } = useAppStore((state) => state);
  const [name, setName] = useState(tag.name);
  const save = (nextName: string, color: string) => {
    const trimmed = nextName.trim();
    if (trimmed === "") {
      setName(tag.name);
      return;
    }
    if (trimmed !== tag.name || color !== tag.color) void updateTag(tag.id, trimmed, color);
  };
  return (
    <div className="tag-row" data-testid="tag-row">
      <input
        type="color"
        aria-label={`Colour of ${tag.name}`}
        value={tag.color}
        onChange={(event) => save(name, event.target.value)}
      />
      <input
        aria-label={`Name of ${tag.name}`}
        value={name}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => save(name, tag.color)}
        onKeyDown={(event) => {
          if (event.key === "Enter") save(name, tag.color);
        }}
      />
      <span className="count">{count === 1 ? "1 chat" : `${count} chats`}</span>
      <button
        type="button"
        aria-label={`Delete tag ${tag.name}`}
        onClick={() => void deleteTag(tag.id)}
      >
        Delete
      </button>
    </div>
  );
}

/** The list of all tags: rename, change the colour or delete (the tag leaves every chat). */
export function TagsTab() {
  const tags = useAppStore((state) => state.tags);
  const chatTags = useAppStore((state) => state.chatTags);
  const createTag = useAppStore((state) => state.createTag);
  const [draft, setDraft] = useState("");

  return (
    <section className="card" aria-label="Tags">
      <h2>Tags</h2>
      <p>
        A tag is a coloured label for chats. Deleting a tag takes it off every chat; the chats stay.
      </p>
      {tags.length === 0 && <p>No tags yet.</p>}
      {tags.map((tag) => (
        <TagRow
          key={tag.id}
          tag={tag}
          count={chatTags.filter((link) => link.tagId === tag.id).length}
        />
      ))}
      <div className="tag-row">
        <input
          aria-label="New tag name"
          placeholder="New tag"
          maxLength={40}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && draft.trim() !== "") {
              void createTag(draft.trim(), nextTagColor(tags.length));
              setDraft("");
            }
          }}
        />
      </div>
    </section>
  );
}
