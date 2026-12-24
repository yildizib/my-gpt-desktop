import type { Chat, Project } from "../../lib/chat-types";

export interface ProjectGroup {
  project: Project;
  chats: Chat[];
}

export interface SidebarTree {
  projects: ProjectGroup[];
  standaloneChats: Chat[];
}

/** Pinned chats first; otherwise the incoming order (most recent first) is kept. */
function pinnedFirst(chats: Chat[]): Chat[] {
  return [...chats.filter((chat) => chat.pinned), ...chats.filter((chat) => !chat.pinned)];
}

/**
 * Groups chats under their project and leaves the rest as standalone chats.
 * `matchingIds` (search result) limits the tree to those chats; a project with no match is hidden.
 */
export function buildSidebarTree(
  projects: Project[],
  chats: Chat[],
  matchingIds: ReadonlySet<string> | null,
): SidebarTree {
  const visible = matchingIds ? chats.filter((chat) => matchingIds.has(chat.id)) : chats;
  const groups = projects.map((project) => ({
    project,
    chats: pinnedFirst(visible.filter((chat) => chat.projectId === project.id)),
  }));
  return {
    projects: matchingIds ? groups.filter((group) => group.chats.length > 0) : groups,
    standaloneChats: pinnedFirst(visible.filter((chat) => chat.projectId === null)),
  };
}

/** The chats of one project, pinned first, for the project screen. */
export function chatsInProject(chats: Chat[], projectId: string): Chat[] {
  return pinnedFirst(chats.filter((chat) => chat.projectId === projectId));
}
