import { useState } from "react";
import { ChatRow } from "./ChatRow";
import { dragSource, useDropTarget } from "./drag";
import { moveDestinations } from "./moves";
import { NameInput } from "./NameInput";
import { type MenuItem, RowMenu } from "./RowMenu";
import { type FolderNode, folderDeleteBlock, folderDepth, MAX_FOLDER_DEPTH } from "./tree";
import type { TreeContext } from "./tree-context";

interface FolderBranchProps {
  node: FolderNode;
  /** How deep the folder row sits: 1 for a folder directly under a project. */
  depth: number;
  ctx: TreeContext;
}

export function FolderBranch({ node, depth, ctx }: FolderBranchProps) {
  const { folder } = node;
  const [menuOpen, setMenuOpen] = useState(false);
  const drop = useDropTarget({ kind: "folder", id: folder.id }, ctx.moveItem);
  const creatingHere = ctx.creating?.parentId === folder.id;
  const open = ctx.searching || creatingHere || ctx.expandedFolderIds.includes(folder.id);
  const selected = ctx.selectedPlace?.kind === "folder" && ctx.selectedPlace.id === folder.id;
  const renaming = ctx.renamingId === folder.id;
  const dragged = { kind: "folder", id: folder.id } as const;

  const items: MenuItem[] = [
    {
      label: "New subfolder",
      disabledReason:
        folderDepth(ctx.folders, folder.id) >= MAX_FOLDER_DEPTH
          ? `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels.`
          : null,
      onSelect: () => ctx.startCreate({ parentId: folder.id, projectId: folder.projectId }),
    },
    { label: "Rename", onSelect: () => ctx.startRename(folder.id) },
    { label: "Export…", onSelect: () => ctx.exportItem({ kind: "folder", id: folder.id }) },
    {
      label: "Move to",
      submenu: moveDestinations(ctx.projects, ctx.folders, dragged).map((option) => ({
        label: option.label,
        disabledReason: option.blocked,
        onSelect: () => ctx.moveItem(dragged, option.destination),
      })),
    },
    {
      label: "Delete",
      disabledReason: folderDeleteBlock(ctx.folders, ctx.chats, folder.id),
      onSelect: () => ctx.deleteFolder(folder.id),
    },
  ];

  return (
    <div className="folder-branch">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the row is a drag source and drop target, its buttons do the work */}
      <div
        className={`row folder ${open ? "open" : ""} ${drop.over ? "drop" : ""} ${selected ? "selected" : ""}`}
        style={{ "--depth": depth } as React.CSSProperties}
        data-folder={folder.name}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
        {...dragSource(dragged)}
        {...drop.handlers}
      >
        {renaming ? (
          <NameInput
            label={`Rename folder ${folder.name}`}
            initial={folder.name}
            onCommit={(name) => ctx.commitRename(folder.id, name)}
            onCancel={ctx.cancelEdit}
          />
        ) : (
          <button
            type="button"
            className="main-btn"
            aria-expanded={open}
            onClick={() => ctx.toggleFolder(folder.id)}
          >
            <span className="caret">▶</span>
            <span className="title">{folder.name}</span>
            <span className="count">{node.chatCount}</span>
          </button>
        )}
        <RowMenu
          label={`Folder menu: ${folder.name}`}
          items={items}
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      </div>
      {open && (
        <>
          {creatingHere && (
            <div className="row folder" style={{ "--depth": depth + 1 } as React.CSSProperties}>
              <NameInput
                label="New folder name"
                onCommit={ctx.commitCreate}
                onCancel={ctx.cancelEdit}
              />
            </div>
          )}
          {node.folders.map((child) => (
            <FolderBranch key={child.folder.id} node={child} depth={depth + 1} ctx={ctx} />
          ))}
          {node.chats.map((chat) => (
            <ChatRow key={chat.id} chat={chat} depth={depth + 1} ctx={ctx} />
          ))}
        </>
      )}
    </div>
  );
}
