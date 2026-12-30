import { forwardRef, useMemo, useState } from "react";
import type { Tag } from "../../lib/chat-types";
import { appStore, useAppStore } from "../../store/use-app-store";
import { ChatRow } from "./ChatRow";
import { useDropTarget } from "./drag";
import { FolderBranch } from "./FolderBranch";
import { type Destination, type Dragged, destinationBlock } from "./moves";
import { NameInput } from "./NameInput";
import { ProjectBranch } from "./ProjectBranch";
import { arrowTarget } from "./shortcuts";
import { buildSidebarTree, visibleChatIds } from "./tree";
import type { CreateTarget, TreeContext } from "./tree-context";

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
  const models = useAppStore((state) => state.models);
  const ollamaOn = models.some((model) => model.id.startsWith("ollama:"));
  const connected = [
    ...CONNECTION_LABELS.filter(([key]) => connections[key]),
    ...(ollamaOn ? ([["ollama", "Ollama"]] as const) : []),
  ];
  const activeChatId = useAppStore((state) => state.activeChatId);
  const expandedProjectIds = useAppStore((state) => state.expandedProjectIds);
  const expandedFolderIds = useAppStore((state) => state.expandedFolderIds);
  const folders = useAppStore((state) => state.folders);
  const selectedPlace = useAppStore((state) => state.selectedPlace);
  const tags = useAppStore((state) => state.tags);
  const chatTags = useAppStore((state) => state.chatTags);
  const searchQuery = useAppStore((state) => state.searchQuery);
  const matchingChatIds = useAppStore((state) => state.matchingChatIds);
  const tagFilter = useAppStore((state) => state.tagFilter);
  const answeringChatIds = useAppStore((state) => state.answeringChatIds);
  const approvals = useAppStore((state) => state.approvals);
  // the actions never change; reading them once keeps the tree still while answers arrive
  const {
    newChat,
    openChat,
    openSettings,
    openProject,
    createProject,
    toggleProject,
    togglePinned,
    setSearch,
    toggleFolder,
    selectPlace,
    toggleTagFilter,
    clearFilter,
    createFolder,
    renameFolder,
    deleteFolder,
    deleteProject,
    deleteChat,
    openExport,
    moveFolder,
    setChatFolder,
    moveChat,
    showError,
  } = appStore.getState();
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [creating, setCreating] = useState<CreateTarget | null>(null);

  const tree = useMemo(
    () =>
      buildSidebarTree(
        projects,
        chats,
        visibleChatIds(chats, chatTags, matchingChatIds, tagFilter),
        folders,
      ),
    [projects, chats, matchingChatIds, folders, chatTags, tagFilter],
  );
  const tagsByChat = useMemo(() => {
    const byId = new Map(tags.map((tag) => [tag.id, tag]));
    const result: Record<string, Tag[]> = {};
    for (const link of chatTags) {
      const tag = byId.get(link.tagId);
      if (!tag) continue;
      result[link.chatId] = [...(result[link.chatId] ?? []), tag];
    }
    return result;
  }, [tags, chatTags]);
  const filtering = tagFilter.length > 0;
  const searching = searchQuery.trim() !== "" || filtering;

  const placeName =
    selectedPlace?.kind === "folder"
      ? folders.find((folder) => folder.id === selectedPlace.id)?.name
      : selectedPlace?.kind === "project"
        ? projects.find((project) => project.id === selectedPlace.id)?.name
        : undefined;

  const moveItem = (item: Dragged, destination: Destination) => {
    const block = destinationBlock(folders, item, destination);
    if (block) {
      showError(block);
      return;
    }
    const projectId = destination.kind === "project" ? destination.id : null;
    if (item.kind === "chat") {
      if (destination.kind === "folder") void setChatFolder(item.id, destination.id);
      else void moveChat(item.id, projectId);
    } else if (destination.kind === "folder") {
      void moveFolder(item.id, destination.id, null);
    } else {
      void moveFolder(item.id, null, projectId);
    }
  };

  /** Runs a store action and keeps the name field open when it failed, so the name can be fixed. */
  const finishEdit = async (action: Promise<void>) => {
    await action;
    if (appStore.getState().error === null) {
      setCreating(null);
      setRenamingId(null);
    }
  };

  const ctx: TreeContext = {
    projects,
    folders,
    chats,
    activeChatId,
    answeringChatIds,
    waitingChatIds: approvals.map((approval) => approval.chatId),
    tagsByChat,
    expandedFolderIds,
    searching,
    selectedPlace,
    renamingId,
    creating,
    openChat,
    togglePinned: (id) => void togglePinned(id),
    toggleFolder: (id) => {
      selectPlace({ kind: "folder", id });
      toggleFolder(id);
    },
    startCreate: (target) => {
      setRenamingId(null);
      setCreating(target);
    },
    startRename: (id) => {
      setCreating(null);
      setRenamingId(id);
    },
    cancelEdit: () => {
      setCreating(null);
      setRenamingId(null);
    },
    commitCreate: (name) => {
      if (creating) void finishEdit(createFolder(name, creating.parentId, creating.projectId));
    },
    commitRename: (id, name) => void finishEdit(renameFolder(id, name)),
    deleteFolder: (id) => void deleteFolder(id),
    deleteProject: (id) => void deleteProject(id),
    deleteChat: (id) => void deleteChat(id),
    exportItem: openExport,
    moveItem,
  };
  const nothingFound =
    tree.projects.length === 0 &&
    tree.standaloneFolders.length === 0 &&
    tree.standaloneChats.length === 0;
  const standaloneDrop = useDropTarget({ kind: "standalone" }, moveItem);
  const creatingStandalone = creating?.parentId === null && creating.projectId === null;

  return (
    <aside className="side" aria-label="Chats and projects">
      <div className="side-top">
        <button type="button" className="btn-new" onClick={() => void newChat()}>
          ＋ New chat{placeName && ` in ${placeName}`} <kbd>⌘N</kbd>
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
        {tags.length > 0 && (
          <fieldset className="tag-filter">
            <legend className="sr-only">Filter by tag</legend>
            {tags.map((tag) => (
              <button
                type="button"
                key={tag.id}
                className={`tag-filter-btn ${tagFilter.includes(tag.id) ? "on" : ""}`}
                aria-pressed={tagFilter.includes(tag.id)}
                style={{ borderColor: tag.color }}
                onClick={() => toggleTagFilter(tag.id)}
              >
                <i className="tag-dot" style={{ background: tag.color }} />
                {tag.name}
              </button>
            ))}
          </fieldset>
        )}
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
        {searching && nothingFound && (
          <div className="no-match" role="status">
            <p>No chats match.</p>
            <button type="button" className="link-btn" onClick={() => void clearFilter()}>
              Clear filter
            </button>
          </div>
        )}
        {tree.projects.map((group) => (
          <ProjectBranch
            key={group.project.id}
            group={group}
            open={searching || expandedProjectIds.includes(group.project.id)}
            ctx={ctx}
            onToggle={() => {
              selectPlace({ kind: "project", id: group.project.id });
              toggleProject(group.project.id);
            }}
            onSettings={() => openProject(group.project.id)}
          />
        ))}
        <div
          className={`group-title ${standaloneDrop.over ? "drop" : ""}`}
          {...standaloneDrop.handlers}
        >
          <button type="button" className="group-btn" onClick={() => selectPlace(null)}>
            Chats
          </button>
          <span className="sp" />
          <button
            type="button"
            className="plus-btn"
            aria-label="New folder"
            title="New folder"
            onClick={() => ctx.startCreate({ parentId: null, projectId: null })}
          >
            ＋
          </button>
        </div>
        {creatingStandalone && (
          <div className="row folder" style={{ "--depth": 0 } as React.CSSProperties}>
            <NameInput
              label="New folder name"
              onCommit={ctx.commitCreate}
              onCancel={ctx.cancelEdit}
            />
          </div>
        )}
        {tree.standaloneFolders.map((node) => (
          <FolderBranch key={node.folder.id} node={node} depth={0} ctx={ctx} />
        ))}
        {tree.standaloneChats.length === 0 && tree.standaloneFolders.length === 0 ? (
          <div className="group-title plain">No chats</div>
        ) : (
          tree.standaloneChats.map((chat) => (
            <ChatRow key={chat.id} chat={chat} depth={0} ctx={ctx} />
          ))
        )}
      </nav>

      <div className="side-foot">
        <button type="button" className="link-btn" onClick={openSettings}>
          ⚙ Settings
        </button>
        {connected.length > 0 && (
          <div className="conn">
            {connected.map(([key, label]) => (
              <span key={key} data-testid={`conn-${key}`} data-on="true">
                <i className="dot on" />
                {label}
              </span>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
});
