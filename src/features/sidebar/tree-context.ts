import type { Chat, Folder, Project, Tag } from "../../lib/chat-types";
import type { Place } from "../../store/app-store";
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
  /** The chats that are being answered, and those of them that wait for a tool approval. */
  answeringChatIds: string[];
  waitingChatIds: string[];
  /** The tags of each chat, by chat id. */
  tagsByChat: Record<string, Tag[]>;
  expandedFolderIds: string[];
  searching: boolean;
  selectedPlace: Place | null;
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
  deleteProject(id: string): void;
  deleteChat(id: string): void;
  exportItem(target: { kind: "chat" | "folder" | "project"; id: string }): void;
  moveItem(item: Dragged, destination: Destination): void;
}
