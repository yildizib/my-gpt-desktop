import type {
  Attachment,
  Chat,
  ChatApi,
  ChatTag,
  Compaction,
  Folder,
  Message,
  Project,
  ReplyStreamer,
  SummarySegment,
  Tag,
  TokenUse,
} from "../../src/lib/chat-types";

/** In-memory ChatApi for tests. Newest chat first, like the real list. */
export function createMemoryChatApi(
  seed: {
    projects?: Project[];
    chats?: Chat[];
    folders?: Folder[];
    tags?: Tag[];
    chatTags?: ChatTag[];
    /** The models the fake offers; the two built-in ones when not given. */
    models?: { id: string; name: string }[];
  } = {},
) {
  let folders = [...(seed.folders ?? [])];
  let tags: Tag[] = [...(seed.tags ?? [])];
  let chatTags: ChatTag[] = [...(seed.chatTags ?? [])];
  let projects = [...(seed.projects ?? [])];
  let chats = [...(seed.chats ?? [])];
  let summaries: (SummarySegment & { chatId: string; mergedInto: number | null })[] = [];
  let nextSummary = 1;
  let nextId = 1;
  let attachments: Attachment[] = [];
  let nextAttachment = 1;
  const fileTexts = new Map<string, string>();
  const written: {
    target: string;
    entries: { path: string; text?: string; attachmentId?: string }[];
    asZip: boolean;
  }[] = [];
  let signedIn = false;
  let googleClient = false;
  let googleSignedIn = false;
  const savedKeys = new Set<string>();
  const searchable = new Map<string, string>();
  const messages: Message[] = [];
  const messageUsage = new Map<number, TokenUse>();
  let compactions: (Compaction & { chatId: string })[] = [];

  const api: ChatApi & {
    setSearchText(chatId: string, text: string): void;
    saved: Message[];
    written: typeof written;
  } = {
    saved: messages,
    written,
    async listProjects() {
      return projects;
    },
    async listTags() {
      return tags;
    },
    async createTag(name, color) {
      if (tags.some((tag) => tag.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`There is already a tag named "${name}".`);
      }
      const tag: Tag = { id: `t-${nextId++}`, name, color };
      tags = [...tags, tag];
      return tag;
    },
    async updateTag(id, name, color) {
      tags = tags.map((tag) => (tag.id === id ? { ...tag, name, color } : tag));
    },
    async deleteTag(id) {
      tags = tags.filter((tag) => tag.id !== id);
      chatTags = chatTags.filter((link) => link.tagId !== id);
    },
    async listChatTags() {
      return chatTags;
    },
    async addChatTag(chatId, tagId) {
      if (!chatTags.some((link) => link.chatId === chatId && link.tagId === tagId)) {
        chatTags = [...chatTags, { chatId, tagId }];
      }
    },
    async removeChatTag(chatId, tagId) {
      chatTags = chatTags.filter((link) => !(link.chatId === chatId && link.tagId === tagId));
    },
    async listFolders() {
      return folders;
    },
    async createFolder(name, parentId, projectId) {
      const folder: Folder = {
        id: `f-${nextId++}`,
        name,
        parentId,
        projectId: parentId
          ? (folders.find((f) => f.id === parentId)?.projectId ?? null)
          : projectId,
      };
      folders = [...folders, folder];
      return folder;
    },
    async renameFolder(id, name) {
      folders = folders.map((folder) => (folder.id === id ? { ...folder, name } : folder));
    },
    async moveFolder(id, parentId, projectId) {
      folders = folders.map((folder) =>
        folder.id === id ? { ...folder, parentId, projectId } : folder,
      );
    },
    async deleteFolder(id) {
      folders = folders.filter((folder) => folder.id !== id);
    },
    async setChatFolder(id, folderId) {
      const projectId = folders.find((folder) => folder.id === folderId)?.projectId;
      chats = chats.map((chat) =>
        chat.id === id
          ? { ...chat, folderId, projectId: folderId ? (projectId ?? null) : chat.projectId }
          : chat,
      );
    },
    async listChats() {
      return chats;
    },
    async createChat(title, projectId, model, folderId = null) {
      const folder = folders.find((item) => item.id === folderId);
      const chat: Chat = {
        id: `new-${nextId++}`,
        projectId: folder ? folder.projectId : projectId,
        folderId: folder ? folder.id : null,
        title,
        titleSource: title === "New chat" ? "default" : "user",
        model,
        pinned: false,
      };
      chats = [chat, ...chats];
      return chat;
    },
    async moveChat(id, projectId) {
      chats = chats.map((chat) => (chat.id === id ? { ...chat, projectId, folderId: null } : chat));
    },
    async outboundSnapshot() {
      return null;
    },
    async renameChat(id, title) {
      chats = chats.map((chat) =>
        chat.id === id ? { ...chat, title, titleSource: "user" } : chat,
      );
    },
    async listSummaries(chatId) {
      return summaries
        .filter((item) => item.chatId === chatId && item.mergedInto === null)
        .sort((a, b) => a.upto - b.upto)
        .map(({ id, level, fromId, upto, text }) => ({ id, level, fromId, upto, text }));
    },
    async addSummary(chatId, fromId, upto, text) {
      const active = await api.listSummaries(chatId);
      const newest = active[active.length - 1];
      if (upto < fromId || (newest && fromId <= newest.upto)) {
        throw new Error("the segment overlaps an active one");
      }
      const made = { id: nextSummary++, chatId, level: 0, fromId, upto, text, mergedInto: null };
      summaries.push(made);
      return { id: made.id, level: 0, fromId, upto, text };
    },
    async mergeSummaries(chatId, ids, text) {
      const active = await api.listSummaries(chatId);
      const parts = active.filter((item) => ids.includes(item.id));
      const first = parts[0];
      const last = parts[parts.length - 1];
      const start = active.findIndex((item) => item.id === first?.id);
      const consecutive = parts.every((item, i) => active[start + i]?.id === item.id);
      if (!first || !last || parts.length < 2 || parts.length !== ids.length || !consecutive) {
        throw new Error("only consecutive active segments merge");
      }
      if (parts.some((item) => item.level !== first.level)) {
        throw new Error("only segments of one level merge");
      }
      const level = first.level + 1;
      const made = {
        id: nextSummary++,
        chatId,
        level,
        fromId: first.fromId,
        upto: last.upto,
        text,
        mergedInto: null,
      };
      summaries = summaries.map((item) =>
        ids.includes(item.id) ? { ...item, mergedInto: made.id } : item,
      );
      summaries.push(made);
      return { id: made.id, level, fromId: made.fromId, upto: made.upto, text };
    },
    async listMessagesPage(chatId, beforeId, limit) {
      const older = messages.filter(
        (message) => message.chatId === chatId && (beforeId === null || message.id < beforeId),
      );
      return { messages: older.slice(-limit), hasOlder: older.length > limit };
    },
    async listMessagesAfter(chatId, afterId) {
      return messages.filter((message) => message.chatId === chatId && message.id > afterId);
    },
    async setAutoTitle(id, title) {
      const target = chats.find((chat) => chat.id === id);
      if (!target || target.titleSource !== "default" || title.trim() === "") return false;
      chats = chats.map((chat) =>
        chat.id === id
          ? { ...chat, title: Array.from(title.trim()).slice(0, 60).join(""), titleSource: "auto" }
          : chat,
      );
      return true;
    },
    async setPinned(id, pinned) {
      chats = chats.map((chat) => (chat.id === id ? { ...chat, pinned } : chat));
    },
    async deleteChat(id) {
      chats = chats.filter((chat) => chat.id !== id);
      compactions = compactions.filter((item) => item.chatId !== id);
    },
    async setMessageUsage(chatId, messageId, usage) {
      const found = messages.find((item) => item.id === messageId && item.chatId === chatId);
      if (!found) throw new Error("no such message in this chat");
      messageUsage.set(messageId, usage);
    },
    async chatUsage(chatId) {
      const sum = (uses: TokenUse[]) =>
        uses.reduce(
          (total, use) => ({
            input: total.input + use.input,
            output: total.output + use.output,
          }),
          { input: 0, output: 0 },
        );
      const answers = messages
        .filter((item) => item.chatId === chatId && messageUsage.has(item.id))
        .map((item) => messageUsage.get(item.id) as TokenUse);
      const own = compactions.filter((item) => item.chatId === chatId);
      return {
        answers: sum(answers),
        compactions: sum(own.flatMap((item) => (item.usage ? [item.usage] : []))),
        last: answers[answers.length - 1] ?? null,
      };
    },
    async addCompaction(chatId, afterId, beforeTokens, afterTokens, text, usage) {
      const made = { id: compactions.length + 1, afterId, beforeTokens, afterTokens, text, usage };
      compactions.push({ ...made, chatId });
      return made;
    },
    async listCompactions(chatId, fromId) {
      return compactions
        .filter((item) => item.chatId === chatId && item.afterId >= fromId)
        .sort((a, b) => a.afterId - b.afterId || a.id - b.id)
        .map(({ chatId: _chat, ...item }) => item);
    },
    async searchChatIds(query) {
      const needle = query.toLowerCase();
      return chats
        .filter(
          (chat) =>
            chat.title.toLowerCase().includes(needle) ||
            (searchable.get(chat.id) ?? "").toLowerCase().includes(needle),
        )
        .map((chat) => chat.id);
    },
    async createProject(name, instructions, defaultModel) {
      const created: Project = { id: `project-${nextId++}`, name, instructions, defaultModel };
      projects = [...projects, created];
      return created;
    },
    async deleteProject(id) {
      const used =
        folders.some((folder) => folder.projectId === id) ||
        chats.some((chat) => chat.projectId === id);
      if (used) throw new Error("The project still has folders or chats in it. Move them first.");
      projects = projects.filter((item) => item.id !== id);
    },
    async updateProject(updated) {
      projects = projects.map((item) => (item.id === updated.id ? updated : item));
    },
    async listAuthMethods(provider) {
      return provider === "openai" ? ["oauth", "apiKey"] : ["apiKey"];
    },
    async listModels() {
      return (
        seed.models ?? [
          { id: "gpt-5", name: "GPT-5" },
          { id: "gpt-4.1", name: "GPT-4.1" },
        ]
      );
    },
    async addAttachment(chatId, name, bytes) {
      if (bytes.byteLength > 20 * 1024 * 1024)
        throw new Error(`${name} is too big: the limit is 20 MB`);
      if (name.endsWith(".bin")) throw new Error(`${name}: this kind of file is not supported`);
      const added = {
        id: `a${nextAttachment++}`,
        chatId,
        name,
        kind: (name.endsWith(".png") ? "image" : "text") as "image" | "text",
        size: bytes.byteLength,
        messageId: null,
      };
      attachments = [...attachments, added];
      fileTexts.set(added.id, new TextDecoder().decode(bytes));
      return added;
    },
    async listAttachments(chatId) {
      return attachments.filter((item) => item.chatId === chatId);
    },
    async readAttachmentText(id) {
      const scanned = attachments.find((item) => item.id === id)?.name.startsWith("scan");
      return {
        text: fileTexts.get(id) ?? "",
        cut: false,
        note: scanned ? "This PDF has no text, so it could not be checked." : null,
      };
    },
    async writeExport(target, entries, asZip) {
      if (target.startsWith("/unwritable")) throw new Error(`could not write ${target}: denied`);
      written.push({ target, entries, asZip });
    },
    async readAttachmentImage() {
      return { mime: "image/png", data: "QUJD" };
    },
    async linkAttachments(ids, messageId) {
      attachments = attachments.map((item) =>
        ids.includes(item.id) ? { ...item, messageId } : item,
      );
    },
    async removeAttachment(id) {
      attachments = attachments.filter((item) => item.id !== id);
    },
    async setChatModel(id, model) {
      chats = chats.map((chat) => (chat.id === id ? { ...chat, model } : chat));
    },
    async oauthStatus() {
      return { signedIn, email: signedIn ? "me@example.com" : null };
    },
    async oauthSignIn() {
      signedIn = true;
      return { signedIn, email: "me@example.com" };
    },
    async oauthCancelSignIn() {},
    async oauthSignOut() {
      signedIn = false;
      return true;
    },
    async googleStatus() {
      return {
        clientConfigured: googleClient,
        signedIn: googleSignedIn,
        email: googleSignedIn ? "user@example.com" : null,
      };
    },
    async googleSaveClient(clientId) {
      if (!clientId.endsWith(".apps.googleusercontent.com")) throw new Error("bad client ID");
      googleClient = true;
    },
    async googleRemoveClient() {
      googleClient = false;
      googleSignedIn = false;
    },
    async googleSignIn() {
      if (!googleClient) throw new Error("add your Google client ID and secret first");
      googleSignedIn = true;
      return { clientConfigured: true, signedIn: true, email: "user@example.com" };
    },
    async googleSignOut() {
      googleSignedIn = false;
      return true;
    },
    async hasApiKey(provider) {
      return savedKeys.has(provider);
    },
    async saveApiKey(provider) {
      savedKeys.add(provider);
    },
    async deleteApiKey(provider) {
      savedKeys.delete(provider);
    },
    async listMessages(chatId) {
      return messages.filter((message) => message.chatId === chatId);
    },
    async addMessage(chatId, role, text) {
      const message: Message = { id: messages.length + 1, chatId, role, text };
      messages.push(message);
      return message;
    },
    setSearchText(chatId, text) {
      searchable.set(chatId, text);
    },
  };
  return api;
}

export function project(id: string, name: string): Project {
  return { id, name, instructions: "", defaultModel: "gpt-5" };
}

export function chat(id: string, title: string, overrides: Partial<Chat> = {}): Chat {
  return {
    id,
    projectId: null,
    folderId: null,
    title,
    titleSource: title === "New chat" ? "default" : "user",
    model: "gpt-5",
    pinned: false,
    ...overrides,
  };
}

/** Emits the given deltas, then optionally stays open until the signal is aborted (like a live stream). */
export function scriptedStreamer(
  deltas: string[],
  options: { holdOpen?: boolean; failWith?: Error; usage?: TokenUse[] } = {},
): ReplyStreamer {
  return {
    async stream(_request, signal, onDelta, _onToolCall, onUsage) {
      for (const delta of deltas) {
        await Promise.resolve();
        onDelta(delta);
      }
      for (const use of options.usage ?? []) onUsage?.(use);
      if (options.failWith) throw options.failWith;
      if (options.holdOpen) {
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()));
      }
    },
  };
}
