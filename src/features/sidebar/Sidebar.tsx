import { forwardRef, useMemo } from "react";
import type { Chat } from "../../lib/chat-types";
import { enabledProviders } from "../../lib/enabled-providers";
import { useAppStore } from "../../store/use-app-store";
import { arrowTarget } from "./shortcuts";
import { buildSidebarTree } from "./tree";

interface ChatRowProps {
  chat: Chat;
  nested: boolean;
  active: boolean;
  onOpen(id: string): void;
  onTogglePinned(id: string): void;
}

function ChatRow({ chat, nested, active, onOpen, onTogglePinned }: ChatRowProps) {
  const className = ["row", "chat-item", nested ? "nested" : "", active ? "active" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={className}>
      <button
        type="button"
        className="main-btn"
        aria-current={active ? "true" : undefined}
        onClick={() => onOpen(chat.id)}
      >
        <span className="title">{chat.title}</span>
      </button>
      <button
        type="button"
        className={`icon-only ${chat.pinned ? "on" : ""}`}
        aria-label={chat.pinned ? "Unpin chat" : "Pin chat"}
        aria-pressed={chat.pinned}
        onClick={() => onTogglePinned(chat.id)}
      >
        {chat.pinned ? "📌" : "📍"}
      </button>
    </div>
  );
}

/** Arrow keys move focus between the sidebar's rows, so no Tab key (or macOS Full Keyboard Access) is needed. */
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>(".main-btn, .link-btn"),
  );
  const current = rows.indexOf(document.activeElement as HTMLButtonElement);
  const target = arrowTarget(event.key, current, rows.length);
  if (target === null) return;
  event.preventDefault();
  rows[target]?.focus();
}

const CONNECTION_LABELS = [
  ["openai", "OpenAI"],
  ["gemini", "Gemini"],
  ["claude", "Claude"],
] as const;

export const Sidebar = forwardRef<HTMLInputElement>(function Sidebar(_props, searchRef) {
  const projects = useAppStore((state) => state.projects);
  const chats = useAppStore((state) => state.chats);
  const connections = useAppStore((state) => state.connections);
  const activeChatId = useAppStore((state) => state.activeChatId);
  const expandedProjectIds = useAppStore((state) => state.expandedProjectIds);
  const searchQuery = useAppStore((state) => state.searchQuery);
  const matchingChatIds = useAppStore((state) => state.matchingChatIds);
  const {
    newChat,
    openChat,
    openSettings,
    openProject,
    createProject,
    toggleProject,
    togglePinned,
    setSearch,
  } = useAppStore((state) => state);

  const tree = useMemo(
    () => buildSidebarTree(projects, chats, matchingChatIds ? new Set(matchingChatIds) : null),
    [projects, chats, matchingChatIds],
  );
  const searching = searchQuery.trim() !== "";

  return (
    <aside className="side" aria-label="Chats and projects">
      <div className="side-top">
        <button type="button" className="btn-new" onClick={() => void newChat()}>
          ＋ New chat <kbd>⌘N</kbd>
        </button>
        <label className="search">
          🔍
          <input
            ref={searchRef}
            value={searchQuery}
            onChange={(event) => void setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown") return;
              const first = event.currentTarget
                .closest(".side")
                ?.querySelector<HTMLButtonElement>("nav .main-btn");
              if (!first) return;
              event.preventDefault();
              first.focus();
            }}
            placeholder="Search chats  ⌘K"
            autoComplete="off"
          />
        </label>
      </div>

      <nav className="scroll" onKeyDown={moveFocus}>
        <div className="group-title">
          Projects
          <span className="sp" />
          <button
            type="button"
            className="plus-btn"
            aria-label="New project"
            title="New project"
            onClick={() => void createProject()}
          >
            ＋
          </button>
        </div>
        {tree.projects.map(({ project, chats: projectChats }) => {
          const open = searching || expandedProjectIds.includes(project.id);
          return (
            <div key={project.id}>
              <div className={`row proj ${open ? "open" : ""}`}>
                <button
                  type="button"
                  className="main-btn"
                  aria-expanded={open}
                  onClick={() => toggleProject(project.id)}
                >
                  <span className="caret">▶</span>
                  <span>{project.name}</span>
                  <span className="count">{projectChats.length}</span>
                </button>
                <button
                  type="button"
                  className="icon-only"
                  aria-label={`Project settings: ${project.name}`}
                  title="Project settings"
                  onClick={() => openProject(project.id)}
                >
                  ⚙
                </button>
              </div>
              {open &&
                projectChats.map((chat) => (
                  <ChatRow
                    key={chat.id}
                    chat={chat}
                    nested
                    active={chat.id === activeChatId}
                    onOpen={openChat}
                    onTogglePinned={(id) => void togglePinned(id)}
                  />
                ))}
            </div>
          );
        })}

        <div className="group-title">Chats</div>
        {tree.standaloneChats.length === 0 ? (
          <div className="group-title plain">No chats</div>
        ) : (
          tree.standaloneChats.map((chat) => (
            <ChatRow
              key={chat.id}
              chat={chat}
              nested={false}
              active={chat.id === activeChatId}
              onOpen={openChat}
              onTogglePinned={(id) => void togglePinned(id)}
            />
          ))
        )}
      </nav>

      <div className="side-foot">
        <button type="button" className="link-btn" onClick={openSettings}>
          ⚙ Settings
        </button>
        <div className="conn">
          {CONNECTION_LABELS.filter(([key]) => enabledProviders().includes(key)).map(
            ([key, label]) => (
              <span key={key} data-testid={`conn-${key}`} data-on={connections[key]}>
                <i className={connections[key] ? "dot on" : "dot"} />
                {label}
              </span>
            ),
          )}
        </div>
      </div>
    </aside>
  );
});
