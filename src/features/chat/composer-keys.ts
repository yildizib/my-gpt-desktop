export type ComposerKeyAction = "send" | "newline";

interface ComposerKey {
  key: string;
  shiftKey: boolean;
  /** True while an input method (for example Japanese or Chinese) is composing text. */
  isComposing: boolean;
}

/** Enter sends the message; Shift+Enter inserts a new line. Other keys keep their default. */
export function composerKeyAction(input: ComposerKey): ComposerKeyAction | null {
  if (input.key !== "Enter" || input.isComposing) return null;
  return input.shiftKey ? "newline" : "send";
}

/**
 * The instructions of a `/compact` command (empty when it has none), or null when the text is not
 * one. Only the command at the very start counts: "/compactly" or "a /compact" is a message.
 */
export function compactCommand(text: string): string | null {
  const match = /^\/compact(?:\s+([\s\S]*))?$/.exec(text.trim());
  return match ? (match[1] ?? "").trim() : null;
}
