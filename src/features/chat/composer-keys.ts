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

/** A command the "/" list offers (E27-C8). */
export interface ComposerCommand {
  name: string;
  hint: string;
}

export const COMPOSER_COMMANDS: readonly ComposerCommand[] = [
  { name: "/compact", hint: "Summarize the earlier messages; text after it guides the summary" },
];

/**
 * The commands the list offers for the box's text: only while the text is a "/" word at the very
 * start with nothing after it, and only the commands that begin with it.
 */
export function matchingCommands(text: string): readonly ComposerCommand[] {
  if (!/^\/\S*$/.test(text)) return [];
  return COMPOSER_COMMANDS.filter((command) => command.name.startsWith(text));
}
