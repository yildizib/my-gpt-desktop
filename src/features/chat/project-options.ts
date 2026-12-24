import type { Project } from "../../lib/chat-types";

export const VISIBLE_PROJECTS = 5;

export interface ProjectOptions {
  shown: Project[];
  /** Projects that match but are not shown until the user narrows the search. */
  hidden: number;
}

/** The projects to list: all matches while searching, otherwise only the first few. */
export function projectOptions(projects: Project[], query: string): ProjectOptions {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? projects.filter((project) => project.name.toLowerCase().includes(needle))
    : projects;
  const shown = matches.slice(0, VISIBLE_PROJECTS);
  return { shown, hidden: matches.length - shown.length };
}
