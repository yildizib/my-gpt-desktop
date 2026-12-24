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

export type MessageRole = "user" | "assistant" | "system";

export interface Message {
  id: number;
  chatId: string;
  role: MessageRole;
  text: string;
}

/** A message as shown in the chat view; the unsaved answer being streamed has `streaming` set. */
export interface ChatMessage extends Message {
  streaming?: boolean;
}

/** Produces an assistant answer as text deltas. The provider implementation arrives in E02 T04. */
export interface ReplyStreamer {
  /** Calls onDelta for each piece of text, in order. Must stop when the signal is aborted. */
  stream(
    request: { chatId: string; history: Message[] },
    signal: AbortSignal,
    onDelta: (text: string) => void,
  ): Promise<void>;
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
  listMessages(chatId: string): Promise<Message[]>;
  addMessage(chatId: string, role: MessageRole, text: string): Promise<Message>;
}
