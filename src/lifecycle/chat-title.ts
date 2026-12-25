/** The longest title the AI may give a chat (the core cuts it to the same length). */
export const MAX_TITLE_CHARS = 60;

/** What the model is asked after the first answer. It holds no text of the chat. */
export const TITLE_INSTRUCTION =
  "Give this conversation a short title of at most six words in the language of the conversation. " +
  "Reply with the title only: no quotes, no full stop, no explanation.";

/**
 * The title out of the model's reply: the first line without quotes, a trailing full stop or a
 * "Title:" label, cut to the limit. Empty when nothing usable is left.
 */
export function cleanTitle(reply: string): string {
  const firstLine =
    reply
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== "") ?? "";
  let title = firstLine.replace(/^(title|başlık)\s*[:\-–]\s*/i, "");
  title = title.replace(/^[\s"'“”‘’`*#]+|[\s"'“”‘’`*]+$/g, "");
  title = title.replace(/[.。]+$/, "").trim();
  return Array.from(title).slice(0, MAX_TITLE_CHARS).join("").trim();
}
