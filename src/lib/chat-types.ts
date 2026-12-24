export interface Project {
  id: string;
  name: string;
  instructions: string;
  defaultModel: string;
}

export interface Chat {
  id: string;
  projectId: string | null;
  title: string;
  model: string;
  pinned: boolean;
}

/** Everything the interface needs from local storage. The Tauri implementation lives in tauri-chat-api.ts. */
export interface ChatApi {
  listProjects(): Promise<Project[]>;
  listChats(): Promise<Chat[]>;
  createChat(title: string, projectId: string | null, model: string): Promise<Chat>;
  moveChat(id: string, projectId: string | null): Promise<void>;
  setPinned(id: string, pinned: boolean): Promise<void>;
  deleteChat(id: string): Promise<void>;
  searchChatIds(query: string): Promise<string[]>;
}
