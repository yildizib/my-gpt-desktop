import type { Attachment, Message } from "../lib/chat-types";
import type { OutboundMessage } from "./outbound";

/** The most the files of one request may weigh together (the core refuses a single file over 20 MB). */
export const MAX_REQUEST_FILE_BYTES = 30 * 1024 * 1024;

/** What was read from an attached file: its text, or an image to look at. */
export interface FileContent {
  id: string;
  name: string;
  text?: string;
  /** Why the file could not be checked (a scanned PDF has no text). */
  note?: string;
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
 * Adds the files of each message below the (already masked) message: a document as labelled text,
 * as given by `textOf` (which masks it or leaves it as it is), an image as a note plus an entry in
 * the images with the position of its message.
 */
export function appendFiles(
  messages: readonly OutboundMessage[],
  history: readonly Pick<Message, "id">[],
  filesByMessage: ReadonlyMap<number, readonly FileContent[]>,
  textOf: (file: FileContent) => string,
): { messages: OutboundMessage[]; images: OutboundImageInput[] } {
  const images: OutboundImageInput[] = [];
  const result = messages.map((message, index) => {
    let content = message.content;
    for (const file of filesByMessage.get(history[index]?.id ?? -1) ?? []) {
      if (file.image) {
        content += `\n\n[Image: ${file.name}]`;
        images.push({ index, ...file.image });
      } else if (file.text !== undefined) {
        content += `\n\n[File: ${file.name}]\n${textOf(file)}\n[End of file: ${file.name}]`;
      }
    }
    return { ...message, content };
  });
  return { messages: result, images };
}
