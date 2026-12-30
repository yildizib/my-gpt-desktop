import { useState } from "react";
import type { Chat } from "../../lib/chat-types";
import { TagDots } from "../tags/TagChip";
import { dragSource } from "./drag";
import { moveDestinations } from "./moves";
import { type MenuItem, RowMenu } from "./RowMenu";
import type { TreeContext } from "./tree-context";

interface ChatRowProps {
  chat: Chat;
  /** How deep the row sits: 0 for a standalone chat. */
  depth: number;
  ctx: TreeContext;
}

export function ChatRow({ chat, depth, ctx }: ChatRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const active = chat.id === ctx.activeChatId;
  const waiting = ctx.waitingChatIds.includes(chat.id);
  const answering = ctx.answeringChatIds.includes(chat.id);
  const className = ["row", "chat-item", depth > 0 ? "nested" : "", active ? "active" : ""]
    .filter(Boolean)
    .join(" ");
  const dragged = { kind: "chat", id: chat.id } as const;
  const items: MenuItem[] = [
    { label: "Export…", onSelect: () => ctx.exportItem({ kind: "chat", id: chat.id }) },
    {
      label: "Move to",
      submenu: moveDestinations(ctx.projects, ctx.folders, dragged).map((option) => ({
        label: option.label,
        disabledReason: option.blocked,
        onSelect: () => ctx.moveItem(dragged, option.destination),
      })),
    },
    { label: "Delete", onSelect: () => ctx.deleteChat(chat.id) },
  ];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the row is only a drag handle, its buttons do the work
    <div
      className={className}
      style={{ "--depth": depth } as React.CSSProperties}
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      {...dragSource(dragged)}
    >
      <button
        type="button"
        className="main-btn"
        aria-current={active ? "true" : undefined}
        onClick={() => ctx.openChat(chat.id)}
      >
        <span className="title">{chat.title}</span>
        <TagDots tags={ctx.tagsByChat[chat.id] ?? []} />
      </button>
      {waiting ? (
        <span className="chat-state" role="img" aria-label="Waits for your approval">
          ✋
        </span>
      ) : (
        answering && <span className="chat-state busy" role="img" aria-label="Being answered" />
      )}
      <button
        type="button"
        className={`icon-only ${chat.pinned ? "on" : ""}`}
        aria-label={chat.pinned ? "Unpin chat" : "Pin chat"}
        aria-pressed={chat.pinned}
        onClick={() => ctx.togglePinned(chat.id)}
      >
        {chat.pinned ? "📌" : "📍"}
      </button>
      <RowMenu label="Chat menu" items={items} open={menuOpen} onOpenChange={setMenuOpen} />
    </div>
  );
}
