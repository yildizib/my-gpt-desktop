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
