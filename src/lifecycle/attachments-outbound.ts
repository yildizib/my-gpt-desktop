import type { Attachment, Message } from "../lib/chat-types";

/** The most the files of one request may weigh together (the core refuses a single file over 20 MB). */
export const MAX_REQUEST_FILE_BYTES = 30 * 1024 * 1024;

/** What was read from an attached file: its text, or an image to look at. */
export interface FileContent {
  name: string;
  text?: string;
  image?: { mime: string; data: string };
}

/** An image of the request: the position of its message among the messages and the image itself. */
export interface OutboundImageInput {
  index: number;
  mime: string;
  data: string;
}

/** The reason a request carries too many bytes of files, or null when it fits. */
export function requestFilesTooBig(attachments: readonly Attachment[]): string | null {
  const total = attachments.reduce((sum, item) => sum + item.size, 0);
  if (total <= MAX_REQUEST_FILE_BYTES) return null;
  return `The files of this chat weigh ${Math.ceil(total / (1024 * 1024))} MB together; a request may carry at most ${MAX_REQUEST_FILE_BYTES / (1024 * 1024)} MB. Remove a file to send.`;
}

/**
 * The history with the text of each message's files added below it (so masking covers the files
 * too), and the images with the position of their message.
 */
export function withFiles(
  history: readonly Pick<Message, "id" | "role" | "text">[],
  filesByMessage: ReadonlyMap<number, readonly FileContent[]>,
): { history: { role: Message["role"]; text: string }[]; images: OutboundImageInput[] } {
  const images: OutboundImageInput[] = [];
  const result = history.map((message, index) => {
    let text = message.text;
    for (const file of filesByMessage.get(message.id) ?? []) {
      if (file.image) {
        text += `\n\n[Image: ${file.name}]`;
        images.push({ index, ...file.image });
      } else if (file.text !== undefined) {
        text += `\n\n[File: ${file.name}]\n${file.text}\n[End of file: ${file.name}]`;
      }
    }
    return { role: message.role, text };
  });
  return { history: result, images };
}
