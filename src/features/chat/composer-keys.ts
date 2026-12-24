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
