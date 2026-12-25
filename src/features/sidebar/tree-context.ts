import type { Chat, Folder, Project } from "../../lib/chat-types";
import type { Destination, Dragged } from "./moves";

/** Where a new folder is being named. */
export interface CreateTarget {
  parentId: string | null;
  projectId: string | null;
}

/** What the rows of the tree need from the sidebar. */
export interface TreeContext {
  projects: Project[];
  folders: Folder[];
  chats: Chat[];
  activeChatId: string | null;
  expandedFolderIds: string[];
  searching: boolean;
  renamingId: string | null;
  creating: CreateTarget | null;
  openChat(id: string): void;
  togglePinned(id: string): void;
  toggleFolder(id: string): void;
  startCreate(target: CreateTarget): void;
  startRename(id: string): void;
  cancelEdit(): void;
  commitCreate(name: string): void;
  commitRename(id: string, name: string): void;
  deleteFolder(id: string): void;
  moveItem(item: Dragged, destination: Destination): void;
}
