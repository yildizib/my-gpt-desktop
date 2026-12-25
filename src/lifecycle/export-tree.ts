import type { Chat, Folder, Tag } from "../lib/chat-types";
import {
  type ChatExportInput,
  type ExportEntry,
  type ExportOptions,
  renderChat,
} from "./export-chat";
import { UniqueNames } from "./export-names";
import { maskFileText } from "./mask-file";
import { applyRules, createPreviewVault, type MaskingRule } from "./masking-rules";

/** One chat of a tree export: what to export, loaded only when its turn comes. */
export interface TreeChat {
  chat: Chat;
  tags: Tag[];
  load(): Promise<Pick<ChatExportInput, "messages" | "attachments" | "textOf" | "masking">>;
}

export interface TreeExportInput {
  /** The name of the folder or project; it names the ZIP file. */
  name: string;
  kind: "folder" | "project";
  /** The folders below the exported place (for a folder: its subfolders), as a flat list. */
  folders: Folder[];
  /** The id the folders hang from: the exported folder, or null for the top of a project. */
  rootFolderId: string | null;
  chats: TreeChat[];
  exportedAt: Date;
  /** The masking rules, for the names of folders and tags in a masked export. */
  rules: readonly MaskingRule[];
  onProgress?(done: number, total: number): void;
}

export interface BuiltTreeExport {
  entries: ExportEntry[];
  fileName: string;
}

/** Lets the window draw between two chats, so a large export never freezes it. */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * A folder or project as a ZIP: the same folder structure, one file per chat, the files of each
 * chat in a `files` folder and a `manifest.json` that lists everything.
 */
export async function buildTreeExport(
  input: TreeExportInput,
  options: ExportOptions,
): Promise<BuiltTreeExport> {
  const entries: ExportEntry[] = [];
  // folder and tag names have no vault: a masked export runs the rules over them
  const preview = createPreviewVault();
  const label = (name: string) => (options.masked ? applyRules(name, input.rules, preview) : name);
  const directoryNames = new Map<string | null, UniqueNames>();
  const namesIn = (folderId: string | null) => {
    const known = directoryNames.get(folderId);
    if (known) return known;
    const created = new UniqueNames();
    directoryNames.set(folderId, created);
    return created;
  };
  const folderIds = new Set(input.folders.map((folder) => folder.id));
  const parentOf = (folder: Folder) =>
    folder.parentId !== null && folderIds.has(folder.parentId)
      ? folder.parentId
      : input.rootFolderId;

  // folder paths, parents first
  const pathOfFolder = new Map<string | null, string>([[input.rootFolderId, ""]]);
  const pending = [...input.folders];
  for (
    let guard = pending.length * pending.length + 1;
    pending.length > 0 && guard > 0;
    guard -= 1
  ) {
    const folder = pending.shift() as Folder;
    const parent = parentOf(folder);
    const parentPath = pathOfFolder.get(parent);
    if (parentPath === undefined) {
      pending.push(folder);
      continue;
    }
    const name = namesIn(parent).take(label(folder.name));
    pathOfFolder.set(folder.id, parentPath === "" ? name : `${parentPath}/${name}`);
  }

  const manifestFolders = input.folders.map((folder) => ({
    id: folder.id,
    name: label(folder.name),
    path: pathOfFolder.get(folder.id) ?? "",
  }));
  const manifestChats: unknown[] = [];
  const fileKeys = new UniqueNames();
  const extension = options.format === "json" ? ".json" : ".md";

  for (const [index, item] of input.chats.entries()) {
    input.onProgress?.(index, input.chats.length);
    await breathe();
    const folderId =
      item.chat.folderId !== null && folderIds.has(item.chat.folderId)
        ? item.chat.folderId
        : input.rootFolderId;
    const directory = pathOfFolder.get(folderId) ?? "";
    const loaded = await item.load();
    const title = options.masked
      ? maskFileText(item.chat.title, [], input.rules, loaded.masking.vault)
      : item.chat.title;
    const file = namesIn(folderId).take(title, extension);
    const chatPath = directory === "" ? file : `${directory}/${file}`;
    const depth = chatPath.split("/").length - 1;
    const rendered = await renderChat(
      { chat: item.chat, exportedAt: input.exportedAt, ...loaded },
      options,
      { filesDir: `files/${fileKeys.take(item.chat.title)}`, linkPrefix: "../".repeat(depth) },
    );
    entries.push({ path: chatPath, text: rendered.text }, ...rendered.files);
    manifestChats.push({
      id: item.chat.id,
      title,
      path: chatPath,
      folderId: item.chat.folderId,
      model: item.chat.model,
      tags: item.tags.map((tag) => label(tag.name)),
      files: rendered.paths,
    });
  }
  input.onProgress?.(input.chats.length, input.chats.length);

  const manifest = {
    name: label(input.name),
    kind: input.kind,
    exportedAt: input.exportedAt.toISOString(),
    masked: options.masked,
    folders: manifestFolders,
    chats: manifestChats,
    tags: [...new Set(input.chats.flatMap((item) => item.tags.map((tag) => label(tag.name))))],
  };
  entries.push({ path: "manifest.json", text: JSON.stringify(manifest, null, 2) });
  return { entries, fileName: `${new UniqueNames().take(label(input.name))}.zip` };
}
