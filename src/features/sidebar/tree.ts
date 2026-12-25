import type { Chat, ChatTag, Folder, Project } from "../../lib/chat-types";

/** How many levels of folders may be nested (the core enforces the same limit). */
export const MAX_FOLDER_DEPTH = 3;

export interface FolderNode {
  folder: Folder;
  folders: FolderNode[];
  chats: Chat[];
  /** Chats in this folder and in the folders below it. */
  chatCount: number;
}

export interface ProjectGroup {
  project: Project;
  /** The top-level folders of the project. */
  folders: FolderNode[];
  /** The chats of the project that are not in a folder. */
  chats: Chat[];
  /** Every chat of the project, in folders or not. */
  chatCount: number;
}

export interface SidebarTree {
  projects: ProjectGroup[];
  standaloneFolders: FolderNode[];
  standaloneChats: Chat[];
}

/** Pinned chats first; otherwise the incoming order (most recent first) is kept. */
function pinnedFirst(chats: Chat[]): Chat[] {
  return [...chats.filter((chat) => chat.pinned), ...chats.filter((chat) => !chat.pinned)];
}

function byName(folders: Folder[]): Folder[] {
  return [...folders].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

function buildNodes(
  folders: Folder[],
  chats: Chat[],
  parentId: string | null,
  projectId: string | null,
  hideEmpty: boolean,
): FolderNode[] {
  const nodes = byName(
    folders.filter((folder) => folder.parentId === parentId && folder.projectId === projectId),
  ).map((folder) => {
    const inside = buildNodes(folders, chats, folder.id, projectId, hideEmpty);
    const own = pinnedFirst(chats.filter((chat) => chat.folderId === folder.id));
    const chatCount = own.length + inside.reduce((sum, node) => sum + node.chatCount, 0);
    return { folder, folders: inside, chats: own, chatCount };
  });
  return hideEmpty ? nodes.filter((node) => node.chatCount > 0) : nodes;
}

/**
 * Groups chats under their project and folders and leaves the rest as standalone chats.
 * `matchingIds` (search result) limits the tree to those chats; a project or folder with no match
 * is hidden.
 */
export function buildSidebarTree(
  projects: Project[],
  chats: Chat[],
  matchingIds: ReadonlySet<string> | null,
  folders: Folder[] = [],
): SidebarTree {
  const visible = matchingIds ? chats.filter((chat) => matchingIds.has(chat.id)) : chats;
  const hideEmpty = matchingIds !== null;
  const groups = projects.map((project): ProjectGroup => {
    const inProject = visible.filter((chat) => chat.projectId === project.id);
    return {
      project,
      folders: buildNodes(folders, inProject, null, project.id, hideEmpty),
      chats: pinnedFirst(inProject.filter((chat) => chat.folderId === null)),
      chatCount: inProject.length,
    };
  });
  const loose = visible.filter((chat) => chat.projectId === null);
  return {
    projects: hideEmpty ? groups.filter((group) => group.chatCount > 0) : groups,
    standaloneFolders: buildNodes(folders, loose, null, null, hideEmpty),
    standaloneChats: pinnedFirst(loose.filter((chat) => chat.folderId === null)),
  };
}

/** The chats of one project, pinned first, for the project screen. */
export function chatsInProject(chats: Chat[], projectId: string): Chat[] {
  return pinnedFirst(chats.filter((chat) => chat.projectId === projectId));
}

function folderById(folders: Folder[], id: string): Folder | undefined {
  return folders.find((folder) => folder.id === id);
}

/** The level of a folder: 1 for a top-level folder. */
export function folderDepth(folders: Folder[], id: string): number {
  let depth = 0;
  let current = folderById(folders, id);
  while (current && depth <= MAX_FOLDER_DEPTH) {
    depth += 1;
    current = current.parentId === null ? undefined : folderById(folders, current.parentId);
  }
  return depth;
}

/** How many levels a folder and the folders inside it take: 1 for a folder without folders. */
export function folderHeight(folders: Folder[], id: string): number {
  const below = folders.filter((folder) => folder.parentId === id);
  return 1 + Math.max(0, ...below.map((folder) => folderHeight(folders, folder.id)));
}

/** Whether `candidate` is `folderId` or lies somewhere inside it. */
export function isInsideFolder(folders: Folder[], candidate: string, folderId: string): boolean {
  let current = folderById(folders, candidate);
  let steps = 0;
  while (current && steps <= MAX_FOLDER_DEPTH + 1) {
    if (current.id === folderId) return true;
    steps += 1;
    current = current.parentId === null ? undefined : folderById(folders, current.parentId);
  }
  return false;
}

/** Why a folder cannot be deleted, or null when it can (it is empty). */
export function folderDeleteBlock(folders: Folder[], chats: Chat[], id: string): string | null {
  if (folders.some((folder) => folder.parentId === id)) {
    return "The folder still has folders in it. Move or delete them first.";
  }
  if (chats.some((chat) => chat.folderId === id)) {
    return "The folder still has chats in it. Move them first.";
  }
  return null;
}

/** Why a project cannot be deleted, or null when it can (it is empty, ADR 0007). */
export function projectDeleteBlock(folders: Folder[], chats: Chat[], id: string): string | null {
  const used =
    folders.some((folder) => folder.projectId === id) ||
    chats.some((chat) => chat.projectId === id);
  return used ? "The project still has folders or chats in it. Move them first." : null;
}

/** Why a folder cannot be moved into `parentId`, or null when it can. */
export function folderMoveBlock(folders: Folder[], id: string, parentId: string): string | null {
  if (isInsideFolder(folders, parentId, id)) {
    return "A folder cannot be moved into itself or one of its own folders.";
  }
  if (folderDepth(folders, parentId) + folderHeight(folders, id) > MAX_FOLDER_DEPTH) {
    return `Folders can be nested up to ${MAX_FOLDER_DEPTH} levels.`;
  }
  return null;
}

/** The folder names on the way to a folder, for a "Move to" list. */
export function folderPath(folders: Folder[], id: string): string {
  const names: string[] = [];
  let current = folderById(folders, id);
  while (current && names.length <= MAX_FOLDER_DEPTH) {
    names.unshift(current.name);
    current = current.parentId === null ? undefined : folderById(folders, current.parentId);
  }
  return names.join(" / ");
}

/**
 * The chats the sidebar may show: those that match the search and carry every chosen tag, or null
 * when neither a search nor a tag filter is active.
 */
export function visibleChatIds(
  chats: Chat[],
  chatTags: ChatTag[],
  searchIds: readonly string[] | null,
  tagFilter: readonly string[],
): ReadonlySet<string> | null {
  if (searchIds === null && tagFilter.length === 0) return null;
  const searched = searchIds ? new Set(searchIds) : null;
  return new Set(
    chats
      .filter((chat) => {
        if (searched && !searched.has(chat.id)) return false;
        return tagFilter.every((tagId) =>
          chatTags.some((link) => link.chatId === chat.id && link.tagId === tagId),
        );
      })
      .map((chat) => chat.id),
  );
}
