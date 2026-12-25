import type { Attachment, Chat, Message } from "../lib/chat-types";
import { UniqueNames } from "./export-names";
import { maskFileText } from "./mask-file";
import type { MaskVault } from "./mask-vault";
import type { MaskingRule } from "./masking-rules";

/** One file of an export, as the Rust core writes it: a text, or an original attachment by id. */
export interface ExportEntry {
  path: string;
  text?: string;
  attachmentId?: string;
}

export type ExportFormat = "markdown" | "json";

export interface ExportOptions {
  format: ExportFormat;
  /** Masked (the default): placeholders instead of private values and no original files. */
  masked: boolean;
  includeFiles: boolean;
}

export const DEFAULT_EXPORT: ExportOptions = {
  format: "markdown",
  masked: true,
  includeFiles: false,
};

/** What the export needs to mask: the chat's vault and the masking rules. */
export interface ExportMasking {
  vault: Pick<MaskVault, "mask" | "maskAll">;
  rules: readonly MaskingRule[];
}

export interface ChatExportInput {
  chat: Chat;
  messages: readonly Message[];
  attachments: readonly Attachment[];
  /** The text of a document, for a masked export (images have none). */
  textOf(attachment: Attachment): Promise<string | null>;
  masking: ExportMasking;
  exportedAt: Date;
}

export interface BuiltExport {
  entries: ExportEntry[];
  asZip: boolean;
  /** The suggested file name for the save window. */
  fileName: string;
}

const ROLE_TITLE: Record<string, string> = {
  user: "You",
  assistant: "Assistant",
  system: "System",
};

function maskedText(text: string, masking: ExportMasking): string {
  return maskFileText(text, [], masking.rules, masking.vault);
}

/** One chat as Markdown: title, date, each message with its role; text and code blocks stay as they are. */
export function chatMarkdown(
  chat: Chat,
  messages: readonly { role: string; text: string; files: { name: string; link: string }[] }[],
  exportedAt: Date,
): string {
  const lines = [
    `# ${chat.title}`,
    "",
    `*Exported ${exportedAt.toISOString().slice(0, 10)} · ${chat.model}*`,
  ];
  for (const message of messages) {
    lines.push("", `## ${ROLE_TITLE[message.role] ?? message.role}`, "", message.text);
    for (const file of message.files) lines.push("", `Attached: [${file.name}](${file.link})`);
  }
  return `${lines.join("\n")}\n`;
}

/** Where a chat's files go inside the export and how its text links to them. */
export interface RenderPlace {
  /** The folder of the chat's files inside the export, e.g. `files` or `files/Plan`. */
  filesDir: string;
  /** What to put before a file path to reach it from the chat file, e.g. `../`. */
  linkPrefix: string;
}

/** The text of one chat and the entries of its files, for one place in an export. */
export async function renderChat(
  input: ChatExportInput,
  options: ExportOptions,
  place: RenderPlace,
): Promise<{ text: string; files: ExportEntry[]; paths: string[] }> {
  const { chat, messages, attachments, masking } = input;
  const mask = (text: string) => (options.masked ? maskedText(text, masking) : text);
  const names = new UniqueNames();
  const stored: { attachment: Attachment; path: string; entry: ExportEntry | null }[] = [];
  if (options.includeFiles) {
    for (const attachment of attachments.filter((item) => item.messageId !== null)) {
      if (options.masked) {
        // a masked export holds no original file: only the masked text of a document
        const text = attachment.kind === "image" ? null : await input.textOf(attachment);
        const path =
          text === null ? "" : `${place.filesDir}/${names.take(attachment.name, ".txt")}`;
        stored.push({ attachment, path, entry: text === null ? null : { path, text: mask(text) } });
      } else {
        const path = `${place.filesDir}/${names.take(attachment.name)}`;
        stored.push({ attachment, path, entry: { path, attachmentId: attachment.id } });
      }
    }
  }
  const filesOf = (message: Message) =>
    stored
      .filter((item) => item.attachment.messageId === message.id && item.entry)
      .map((item) => ({ name: item.attachment.name, link: `${place.linkPrefix}${item.path}` }));

  const text =
    options.format === "json"
      ? JSON.stringify(
          {
            chat: { id: chat.id, title: mask(chat.title), model: chat.model, pinned: chat.pinned },
            exportedAt: input.exportedAt.toISOString(),
            masked: options.masked,
            messages: messages.map((message) => ({
              id: message.id,
              role: message.role,
              text: mask(message.text),
              files: filesOf(message).map((file) => file.link),
            })),
          },
          null,
          2,
        )
      : chatMarkdown(
          { ...chat, title: mask(chat.title) },
          messages.map((message) => ({
            role: message.role,
            text: mask(message.text),
            files: filesOf(message),
          })),
          input.exportedAt,
        );
  const written = stored.flatMap((item) => (item.entry ? [item.entry] : []));
  return { text, files: written, paths: written.map((entry) => entry.path) };
}

/** Builds the files of a chat export; the single chat file or, with files, a ZIP. */
export async function buildChatExport(
  input: ChatExportInput,
  options: ExportOptions,
): Promise<BuiltExport> {
  const { text, files } = await renderChat(input, options, { filesDir: "files", linkPrefix: "" });
  const base = new UniqueNames().take(input.chat.title);
  const chatFile = `${base}${options.format === "json" ? ".json" : ".md"}`;
  if (files.length === 0) {
    return { entries: [{ path: chatFile, text }], asZip: false, fileName: chatFile };
  }
  return { entries: [{ path: chatFile, text }, ...files], asZip: true, fileName: `${base}.zip` };
}
