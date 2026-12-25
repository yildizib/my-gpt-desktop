import { useMemo, useState } from "react";
import { useAppStore } from "../../store/use-app-store";
import { nextTagColor } from "./palette";
import { TagChip } from "./TagChip";

/** The tags of the open chat in its header: remove one, add an existing one or make a new one. */
export function ChatTags({ chatId }: { chatId: string }) {
  const tags = useAppStore((state) => state.tags);
  const chatTags = useAppStore((state) => state.chatTags);
  const { addChatTag, removeChatTag, createTag } = useAppStore((state) => state);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");

  const onChat = useMemo(() => {
    const ids = new Set(chatTags.filter((link) => link.chatId === chatId).map((l) => l.tagId));
    return tags.filter((tag) => ids.has(tag.id));
  }, [tags, chatTags, chatId]);
  const available = tags.filter((tag) => !onChat.some((on) => on.id === tag.id));

  async function addNew() {
    const name = draft.trim();
    if (name === "") return;
    // a name that exists (ignoring case) is added, not made twice
    const known = tags.find((tag) => tag.name.toLowerCase() === name.toLowerCase());
    if (known) await addChatTag(chatId, known.id);
    else await createTag(name, nextTagColor(tags.length), chatId);
    setDraft("");
    setOpen(false);
  }

  return (
    <div className="chat-tags">
      {onChat.map((tag) => (
        <TagChip key={tag.id} tag={tag} onRemove={() => void removeChatTag(chatId, tag.id)} />
      ))}
      <div className="menu-host">
        <button
          type="button"
          className="tag-add"
          aria-label="Add tag"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          ＋ Tag
        </button>
        {open && (
          <div className="menu tag-pop" role="dialog" aria-label="Add tag">
            {available.map((tag) => (
              <button
                type="button"
                className="menu-item"
                key={tag.id}
                onClick={() => {
                  void addChatTag(chatId, tag.id);
                  setOpen(false);
                }}
              >
                <TagChip tag={tag} />
              </button>
            ))}
            <input
              aria-label="New tag name"
              placeholder="New tag, then Enter"
              maxLength={40}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void addNew();
                } else if (event.key === "Escape") setOpen(false);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
