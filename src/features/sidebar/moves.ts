import type { Folder, Project } from "../../lib/chat-types";
import { folderMoveBlock, folderPath } from "./tree";

/** What is being moved: a chat or a folder (with everything in it). */
export type Dragged = { kind: "chat"; id: string } | { kind: "folder"; id: string };

/** Where it goes: into a folder, to the top of a project, or to the standalone chats. */
export type Destination =
  { kind: "folder"; id: string } | { kind: "project"; id: string } | { kind: "standalone" };

export interface DestinationOption {
  label: string;
  destination: Destination;
  /** Why the item cannot go here, or null. */
  blocked: string | null;
}

/** Why `dragged` cannot go to `destination`, or null when it can. */
export function destinationBlock(
  folders: Folder[],
  dragged: Dragged,
  destination: Destination,
): string | null {
  if (dragged.kind === "folder" && destination.kind === "folder") {
    return folderMoveBlock(folders, dragged.id, destination.id);
  }
  return null;
}

/** Every place an item can be moved to, for the "Move to" menu. */
export function moveDestinations(
  projects: Project[],
  folders: Folder[],
  dragged: Dragged,
): DestinationOption[] {
  const place = (destination: Destination, label: string): DestinationOption => ({
    label,
    destination,
    blocked: destinationBlock(folders, dragged, destination),
  });
  const projectName = (id: string | null) =>
    id === null ? "Chats" : (projects.find((project) => project.id === id)?.name ?? "Chats");
  const folderOptions = folders
    .map((folder) =>
      place(
        { kind: "folder", id: folder.id },
        `${projectName(folder.projectId)} / ${folderPath(folders, folder.id)}`,
      ),
    )
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  return [
    place({ kind: "standalone" }, "Chats (no project)"),
    ...projects.map((project) => place({ kind: "project", id: project.id }, project.name)),
    // a folder is never offered as a place for itself
    ...folderOptions.filter(
      (option) =>
        !(
          dragged.kind === "folder" &&
          option.destination.kind === "folder" &&
          option.destination.id === dragged.id
        ),
    ),
  ];
}
