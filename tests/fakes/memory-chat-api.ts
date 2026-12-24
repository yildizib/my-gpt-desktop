import type { Chat, ChatApi, Project } from "../../src/lib/chat-types";

/** In-memory ChatApi for tests. Newest chat first, like the real list. */
export function createMemoryChatApi(seed: { projects?: Project[]; chats?: Chat[] } = {}) {
  const projects = [...(seed.projects ?? [])];
  let chats = [...(seed.chats ?? [])];
  let nextId = 1;
  const searchable = new Map<string, string>();

  const api: ChatApi & { setSearchText(chatId: string, text: string): void } = {
    async listProjects() {
      return projects;
    },
    async listChats() {
      return chats;
    },
    async createChat(title, projectId, model) {
      const chat: Chat = { id: `new-${nextId++}`, projectId, title, model, pinned: false };
      chats = [chat, ...chats];
      return chat;
    },
    async moveChat(id, projectId) {
      chats = chats.map((chat) => (chat.id === id ? { ...chat, projectId } : chat));
    },
    async setPinned(id, pinned) {
      chats = chats.map((chat) => (chat.id === id ? { ...chat, pinned } : chat));
    },
    async deleteChat(id) {
      chats = chats.filter((chat) => chat.id !== id);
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
    setSearchText(chatId, text) {
      searchable.set(chatId, text);
    },
  };
  return api;
}

export function project(id: string, name: string): Project {
  return { id, name, instructions: "", defaultModel: "GPT-5" };
}

export function chat(id: string, title: string, overrides: Partial<Chat> = {}): Chat {
  return { id, projectId: null, title, model: "GPT-5", pinned: false, ...overrides };
}
