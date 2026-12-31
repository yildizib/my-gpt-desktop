import { invoke } from "@tauri-apps/api/core";
import type {
  Attachment,
  AuthMethod,
  Chat,
  ChatApi,
  ChatTag,
  ChatUsage,
  Compaction,
  Folder,
  GoogleStatus,
  Message,
  MessagePage,
  Model,
  OAuthStatus,
  Project,
  SummarySegment,
  Tag,
} from "./chat-types";
import { localModels } from "./local-models";

function utf8ToBase64(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export const tauriChatApi: ChatApi = {
  listProjects: () => invoke<Project[]>("list_projects"),
  listChats: () => invoke<Chat[]>("list_chats"),
  createChat: (title, projectId, model, folderId = null) =>
    invoke<Chat>("create_chat", { title, projectId, folderId, model }),
  moveChat: (id, projectId) => invoke<void>("move_chat", { id, projectId }),
  listTags: () => invoke<Tag[]>("list_tags"),
  createTag: (name, color) => invoke<Tag>("create_tag", { name, color }),
  updateTag: (id, name, color) => invoke<void>("update_tag", { id, name, color }),
  deleteTag: (id) => invoke<void>("delete_tag", { id }),
  listChatTags: () => invoke<ChatTag[]>("list_chat_tags"),
  addChatTag: (chatId, tagId) => invoke<void>("add_chat_tag", { chatId, tagId }),
  removeChatTag: (chatId, tagId) => invoke<void>("remove_chat_tag", { chatId, tagId }),
  listFolders: () => invoke<Folder[]>("list_folders"),
  createFolder: (name, parentId, projectId) =>
    invoke<Folder>("create_folder", { name, parentId, projectId }),
  renameFolder: (id, name) => invoke<void>("rename_folder", { id, name }),
  moveFolder: (id, parentId, projectId) => invoke<void>("move_folder", { id, parentId, projectId }),
  deleteFolder: (id) => invoke<void>("delete_folder", { id }),
  setChatFolder: (id, folderId) => invoke<void>("set_chat_folder", { id, folderId }),
  outboundSnapshot: (messageId) => invoke<string | null>("outbound_snapshot", { messageId }),
  renameChat: (id, title) => invoke<void>("rename_chat", { id, title }),
  setAutoTitle: (id, title) => invoke<boolean>("set_auto_title", { id, title }),
  listSummaries: (chatId) => invoke<SummarySegment[]>("list_summaries", { chatId }),
  addSummary: (chatId, fromId, upto, text) =>
    invoke<SummarySegment>("add_summary", { chatId, fromId, upto, text }),
  mergeSummaries: (chatId, ids, text) =>
    invoke<SummarySegment>("merge_summaries", { chatId, ids, text }),
  listMessagesPage: (chatId, beforeId, limit) =>
    invoke<MessagePage>("list_messages_page", { chatId, beforeId, limit }),
  listMessagesAfter: (chatId, afterId) =>
    invoke<Message[]>("list_messages_after", { chatId, afterId }),
  setMessageUsage: (chatId, messageId, usage) =>
    invoke<void>("set_message_usage", { chatId, messageId, usage }),
  chatUsage: (chatId) => invoke<ChatUsage>("chat_usage", { chatId }),
  addCompaction: (chatId, afterId, beforeTokens, afterTokens, text, usage) =>
    invoke<Compaction>("add_compaction", {
      chatId,
      afterId,
      beforeTokens,
      afterTokens,
      text,
      usage,
    }),
  listCompactions: (chatId, fromId) => invoke<Compaction[]>("list_compactions", { chatId, fromId }),
  setPinned: (id, pinned) => invoke<void>("set_pinned", { id, pinned }),
  deleteChat: (id) => invoke<void>("delete_chat", { id }),
  addAttachment: (chatId, name, bytes) =>
    // the file is the raw body; the name travels as base64 of its UTF-8 text
    invoke<Attachment>("add_attachment", bytes, {
      headers: { "chat-id": chatId, "file-name": utf8ToBase64(name) },
    }),
  listAttachments: (chatId) => invoke<Attachment[]>("list_attachments", { chatId }),
  readAttachmentText: (id) =>
    invoke<{ text: string; cut: boolean; note: string | null }>("read_attachment_text", { id }),
  readAttachmentImage: (id) =>
    invoke<{ mime: string; data: string }>("read_attachment_image", { id }),
  writeExport: (target, entries, asZip) => invoke<void>("export_write", { target, entries, asZip }),
  linkAttachments: (ids, messageId) => invoke<void>("link_attachments", { ids, messageId }),
  removeAttachment: (id) => invoke<void>("remove_attachment", { id }),
  searchChatIds: (query) => invoke<string[]>("search_chat_ids", { query }),
  listMessages: (chatId) => invoke<Message[]>("list_messages", { chatId }),
  addMessage: (chatId, role, text) => invoke<Message>("add_message", { chatId, role, text }),
  deleteProject: (id) => invoke<void>("delete_project", { id }),
  createProject: (name, instructions, defaultModel) =>
    invoke<Project>("create_project", { name, instructions, defaultModel }),
  updateProject: ({ id, name, instructions, defaultModel }) =>
    invoke<void>("update_project", { id, name, instructions, defaultModel }),
  listAuthMethods: (provider) => invoke<AuthMethod[]>("list_auth_methods", { provider }),
  listModels: async (providers) => {
    const [cloud, local] = await Promise.all([
      invoke<Model[]>("list_models", { providers }),
      localModels(),
    ]);
    return [...cloud, ...local];
  },
  setChatModel: (id, model) => invoke<void>("set_chat_model", { id, model }),
  oauthStatus: () => invoke<OAuthStatus>("oauth_status"),
  oauthSignIn: () => invoke<OAuthStatus>("oauth_sign_in"),
  oauthCancelSignIn: () => invoke<void>("oauth_cancel_sign_in"),
  oauthSignOut: () => invoke<boolean>("oauth_sign_out"),
  googleStatus: () => invoke<GoogleStatus>("google_status"),
  googleSaveClient: (clientId, clientSecret) =>
    invoke<void>("google_save_client", { clientId, clientSecret }),
  googleRemoveClient: () => invoke<void>("google_remove_client"),
  googleSignIn: () => invoke<GoogleStatus>("google_sign_in"),
  googleSignOut: () => invoke<boolean>("google_sign_out"),
  hasApiKey: (provider) => invoke<boolean>("has_api_key", { provider }),
  saveApiKey: (provider, key) => invoke<void>("save_api_key", { provider, key }),
  deleteApiKey: (provider) => invoke<void>("delete_api_key", { provider }),
};
