import type { OutboundMessage, OutboundToolCall } from "../lifecycle/outbound";
import type { ProviderKey } from "./providers";

export interface Project {
  id: string;
  name: string;
  instructions: string;
  defaultModel: string;
}

/** A folder that sorts chats, inside a project or standalone; folders nest up to 3 levels. */
/** A file attached to a chat (the copy is kept by the core). */
export interface Attachment {
  id: string;
  chatId: string;
  name: string;
  kind: "image" | "pdf" | "docx" | "xlsx" | "text";
  size: number;
  /** The message the file was sent with; null while it waits in the message box. */
  messageId: number | null;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  projectId: string | null;
}

/** A coloured label a chat can carry. */
export interface Tag {
  id: string;
  name: string;
  /** `#rrggbb` */
  color: string;
}

/** One tag on one chat. */
export interface ChatTag {
  chatId: string;
  tagId: string;
}

export interface Chat {
  id: string;
  projectId: string | null;
  /** The folder the chat is sorted into (it then has the folder's project), if any. */
  folderId: string | null;
  title: string;
  /** Who made the title: still the starting one, the AI, or the user (whose title the AI never changes). */
  titleSource: "default" | "auto" | "user";
  model: string;
  pinned: boolean;
}

export interface Model {
  id: string;
  name: string;
}

/** How a user can authenticate with a provider; declared by the provider in the Rust core. */
export type AuthMethod = "oauth" | "apiKey";

export type MessageRole = "user" | "assistant" | "system";

export interface Message {
  id: number;
  chatId: string;
  role: MessageRole;
  text: string;
}

/** A summary of the messages `fromId..=upto`; level 0 is made from messages, higher levels merge segments. */
export interface SummarySegment {
  id: number;
  level: number;
  fromId: number;
  upto: number;
  text: string;
}

/** The tokens one request sent and received, as the provider reported them. */
export interface TokenUse {
  input: number;
  output: number;
}

/** What a chat used so far: answers and compactions apart, and the newest answer's use. */
export interface ChatUsage {
  answers: TokenUse;
  compactions: TokenUse;
  last: TokenUse | null;
}

/** One compaction of a chat; it is shown after the message `afterId`. */
export interface Compaction {
  id: number;
  afterId: number;
  beforeTokens: number;
  afterTokens: number;
  text: string;
  usage: TokenUse | null;
}

/** A page of a chat's messages and whether older ones exist. */
export interface MessagePage {
  messages: Message[];
  hasOlder: boolean;
}

/** A message as shown in the chat view; the unsaved answer being streamed has `streaming` set. */
export interface ChatMessage extends Message {
  streaming?: boolean;
}

/** Produces an assistant answer as text deltas (the real one streams through the Rust core). */
export interface ReplyStreamer {
  /** Calls onDelta for each piece of text, in order. Must stop when the signal is aborted. */
  stream(
    request: {
      chatId: string;
      history: Message[];
      /** The messages to send (after masking) and the user message they belong to. */
      outbound?: {
        messages: OutboundMessage[];
        /** The user message the request belongs to; none for a request that is not a turn (a title). */
        turnMessageId?: number;
        /** The images of the messages, by the position of their message. */
        images?: { index: number; mime: string; data: string }[];
        /** The request offers no tools. */
        withoutTools?: boolean;
      };
    },
    signal: AbortSignal,
    onDelta: (text: string) => void,
    /** Called for each tool call the model made; the arguments are the JSON text it wrote. */
    onToolCall?: (call: OutboundToolCall) => void,
    /** Called with each token use the provider reports for the request. */
    onUsage?: (usage: TokenUse) => void,
  ): Promise<void>;
}

/** Everything the interface needs from local storage. The Tauri implementation lives in tauri-chat-api.ts. */
export type ProviderId = "openai" | "anthropic" | "google";

export interface OAuthStatus {
  signedIn: boolean;
  email: string | null;
}

export interface GoogleStatus {
  clientConfigured: boolean;
  signedIn: boolean;
  email: string | null;
}

export interface ChatApi {
  listProjects(): Promise<Project[]>;
  listChats(): Promise<Chat[]>;
  createChat(
    title: string,
    projectId: string | null,
    model: string,
    folderId?: string | null,
  ): Promise<Chat>;
  moveChat(id: string, projectId: string | null): Promise<void>;
  listTags(): Promise<Tag[]>;
  createTag(name: string, color: string): Promise<Tag>;
  updateTag(id: string, name: string, color: string): Promise<void>;
  deleteTag(id: string): Promise<void>;
  listChatTags(): Promise<ChatTag[]>;
  addChatTag(chatId: string, tagId: string): Promise<void>;
  removeChatTag(chatId: string, tagId: string): Promise<void>;
  listFolders(): Promise<Folder[]>;
  createFolder(name: string, parentId: string | null, projectId: string | null): Promise<Folder>;
  renameFolder(id: string, name: string): Promise<void>;
  moveFolder(id: string, parentId: string | null, projectId: string | null): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  setChatFolder(id: string, folderId: string | null): Promise<void>;
  renameChat(id: string, title: string): Promise<void>;
  /** Gives a chat the title the AI made; false when the title is not the starting one any more. */
  setAutoTitle(id: string, title: string): Promise<boolean>;
  /** The active summary segments of a chat, oldest first (E26-C2). */
  listSummaries(chatId: string): Promise<SummarySegment[]>;
  /** Saves a level-0 segment over the messages `fromId..=upto`, newer than every active one. */
  addSummary(chatId: string, fromId: number, upto: number, text: string): Promise<SummarySegment>;
  /** Merges consecutive active segments of one level into one segment a level up. */
  mergeSummaries(chatId: string, ids: number[], text: string): Promise<SummarySegment>;
  /** The newest `limit` messages before `beforeId` (all the newest when null), oldest first. */
  listMessagesPage(chatId: string, beforeId: number | null, limit: number): Promise<MessagePage>;
  /** The messages after `afterId`, oldest first. */
  listMessagesAfter(chatId: string, afterId: number): Promise<Message[]>;
  /** Keeps the token use the provider reported for an answer. */
  setMessageUsage(chatId: string, messageId: number, usage: TokenUse): Promise<void>;
  /** A chat's token use: answers and compactions apart, and the newest answer's use. */
  chatUsage(chatId: string): Promise<ChatUsage>;
  /** Keeps a record of a compaction that follows the message `afterId`. */
  addCompaction(
    chatId: string,
    afterId: number,
    beforeTokens: number,
    afterTokens: number,
    text: string,
    usage: TokenUse | null,
  ): Promise<Compaction>;
  /** The compactions that follow the message `fromId` or a later one, in order. */
  listCompactions(chatId: string, fromId: number): Promise<Compaction[]>;
  setPinned(id: string, pinned: boolean): Promise<void>;
  deleteChat(id: string): Promise<void>;
  /** Copies a file under the chat; rejects with the reason when the file is refused. */
  addAttachment(chatId: string, name: string, bytes: ArrayBuffer): Promise<Attachment>;
  listAttachments(chatId: string): Promise<Attachment[]>;
  /** The text of an attached document, read on this computer (cut when very long). */
  readAttachmentText(id: string): Promise<{ text: string; cut: boolean; note: string | null }>;
  /** An attached image as base64 with its type. */
  readAttachmentImage(id: string): Promise<{ mime: string; data: string }>;
  /** Writes an export to the chosen path: one file, or all entries as a ZIP. */
  writeExport(
    target: string,
    entries: { path: string; text?: string; attachmentId?: string }[],
    asZip: boolean,
  ): Promise<void>;
  /** Marks the waiting files as sent with a message. */
  linkAttachments(ids: string[], messageId: number): Promise<void>;
  removeAttachment(id: string): Promise<void>;
  searchChatIds(query: string): Promise<string[]>;
  /** The request sent for a user message, as JSON, or null when none was saved. */
  outboundSnapshot(messageId: number): Promise<string | null>;
  listMessages(chatId: string): Promise<Message[]>;
  addMessage(chatId: string, role: MessageRole, text: string): Promise<Message>;
  createProject(name: string, instructions: string, defaultModel: string): Promise<Project>;
  /** Deletes an empty project; one with folders or chats is refused. */
  deleteProject(id: string): Promise<void>;
  updateProject(project: Project): Promise<void>;
  listAuthMethods(provider: ProviderId): Promise<AuthMethod[]>;
  /** The models of the offered providers; the others are not looked up (and not asked of the keychain). */
  listModels(providers: ProviderKey[]): Promise<Model[]>;
  setChatModel(id: string, model: string): Promise<void>;
  /** Whether a ChatGPT account is signed in, and which one. */
  oauthStatus(): Promise<OAuthStatus>;
  /** Opens the browser and resolves once the sign-in finished. */
  oauthSignIn(): Promise<OAuthStatus>;
  oauthCancelSignIn(): Promise<void>;
  /** Resolves to whether the sign-in was also revoked at the provider. */
  oauthSignOut(): Promise<boolean>;
  googleStatus(): Promise<GoogleStatus>;
  /** Saves the user's own Google Cloud OAuth client in the vault. */
  googleSaveClient(clientId: string, clientSecret: string): Promise<void>;
  googleRemoveClient(): Promise<void>;
  googleSignIn(): Promise<GoogleStatus>;
  googleSignOut(): Promise<boolean>;
  hasApiKey(provider: ProviderId): Promise<boolean>;
  saveApiKey(provider: ProviderId, key: string): Promise<void>;
  deleteApiKey(provider: ProviderId): Promise<void>;
}
