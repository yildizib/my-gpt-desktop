export type ShortcutAction = "focus-search" | "new-chat";

interface KeyInput {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
}

/** Maps a key press to a sidebar action: Cmd+K focuses search, Cmd+N opens a new chat. */
export function shortcutAction(input: KeyInput): ShortcutAction | null {
  if (!input.metaKey && !input.ctrlKey) return null;
  switch (input.key.toLowerCase()) {
    case "k":
      return "focus-search";
    case "n":
      return "new-chat";
    default:
      return null;
  }
}

/**
 * The index to focus after an arrow key in a list of `count` rows, or null when the key does not
 * move focus. Moving past either end stays on the first or last row.
 */
export function arrowTarget(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "ArrowDown") return Math.min(current + 1, count - 1);
  if (key === "ArrowUp") return Math.max(current - 1, 0);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}
