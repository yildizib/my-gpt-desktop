import { invoke } from "@tauri-apps/api/core";
import type { Chat, ChatApi, Message, Project } from "./chat-types";

export const tauriChatApi: ChatApi = {
  listProjects: () => invoke<Project[]>("list_projects"),
  listChats: () => invoke<Chat[]>("list_chats"),
  createChat: (title, projectId, model) => invoke<Chat>("create_chat", { title, projectId, model }),
  moveChat: (id, projectId) => invoke<void>("move_chat", { id, projectId }),
  setPinned: (id, pinned) => invoke<void>("set_pinned", { id, pinned }),
  deleteChat: (id) => invoke<void>("delete_chat", { id }),
  searchChatIds: (query) => invoke<string[]>("search_chat_ids", { query }),
  listMessages: (chatId) => invoke<Message[]>("list_messages", { chatId }),
  addMessage: (chatId, role, text) => invoke<Message>("add_message", { chatId, role, text }),
};
