import { useState } from "react";
import { ChatRow } from "./ChatRow";
import { useDropTarget } from "./drag";
import { FolderBranch } from "./FolderBranch";
import { NameInput } from "./NameInput";
import { RowMenu } from "./RowMenu";
import { type ProjectGroup, projectDeleteBlock } from "./tree";
import type { TreeContext } from "./tree-context";

interface ProjectBranchProps {
  group: ProjectGroup;
  open: boolean;
  ctx: TreeContext;
  onToggle(): void;
  onSettings(): void;
}

export function ProjectBranch({ group, open, ctx, onToggle, onSettings }: ProjectBranchProps) {
  const { project } = group;
  const [menuOpen, setMenuOpen] = useState(false);
  const drop = useDropTarget({ kind: "project", id: project.id }, ctx.moveItem);
  const creatingHere = ctx.creating?.parentId === null && ctx.creating.projectId === project.id;
  const shown = open || creatingHere;
  const selected = ctx.selectedPlace?.kind === "project" && ctx.selectedPlace.id === project.id;
  return (
    <div>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the row is a drop target, its buttons do the work */}
      <div
        className={`row proj ${shown ? "open" : ""} ${drop.over ? "drop" : ""} ${selected ? "selected" : ""}`}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenuOpen(true);
        }}
        {...drop.handlers}
      >
        <button type="button" className="main-btn" aria-expanded={shown} onClick={onToggle}>
          <span className="caret">▶</span>
          <span>{project.name}</span>
          <span className="count">{group.chatCount}</span>
        </button>
        <button
          type="button"
          className="icon-only"
          aria-label={`Project settings: ${project.name}`}
          title="Project settings"
          onClick={onSettings}
        >
          ⚙
        </button>
        <RowMenu
          label={`Project menu: ${project.name}`}
          items={[
            {
              label: "New folder",
              onSelect: () => ctx.startCreate({ parentId: null, projectId: project.id }),
            },
            {
              label: "Export…",
              onSelect: () => ctx.exportItem({ kind: "project", id: project.id }),
            },
            {
              label: "Delete",
              disabledReason: projectDeleteBlock(ctx.folders, ctx.chats, project.id),
              onSelect: () => ctx.deleteProject(project.id),
            },
          ]}
          open={menuOpen}
          onOpenChange={setMenuOpen}
        />
      </div>
      {shown && (
        <>
          {creatingHere && (
            <div className="row folder" style={{ "--depth": 1 } as React.CSSProperties}>
              <NameInput
                label="New folder name"
                onCommit={ctx.commitCreate}
                onCancel={ctx.cancelEdit}
              />
            </div>
          )}
          {group.folders.map((node) => (
            <FolderBranch key={node.folder.id} node={node} depth={1} ctx={ctx} />
          ))}
          {group.chats.map((chat) => (
            <ChatRow key={chat.id} chat={chat} depth={1} ctx={ctx} />
          ))}
        </>
      )}
    </div>
  );
}
