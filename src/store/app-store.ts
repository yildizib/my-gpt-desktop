import { createStore } from "zustand/vanilla";
import type {
  Attachment,
  Chat,
  ChatApi,
  ChatMessage,
  ChatTag,
  Folder,
  Model,
  Project,
  ReplyStreamer,
  Tag,
} from "../lib/chat-types";
import { enabledProviders, isModelEnabled } from "../lib/enabled-providers";
import { isLocalModel } from "../lib/local-models";
import {
  appendFiles,
  type FileContent,
  requestFilesTooBig,
} from "../lifecycle/attachments-outbound";
import { cleanTitle, TITLE_INSTRUCTION } from "../lifecycle/chat-title";
import { buildChatExport, type ExportOptions } from "../lifecycle/export-chat";
import { buildTreeExport } from "../lifecycle/export-tree";
import { MAX_IMAGES_CHECKED, readImageText } from "../lifecycle/image-check";
import type { LocalModelMasking } from "../lifecycle/local-masker";
import { maskFileText } from "../lifecycle/mask-file";
import type { MaskVault, VaultRegistry } from "../lifecycle/mask-vault";
import type { MaskingRule } from "../lifecycle/masking-rules";
import { DEFAULT_RULES } from "../lifecycle/masking-rules";
import { buildOutbound, type OutboundMessage } from "../lifecycle/outbound";
import type { ReviewDecision, ReviewFile, SensitiveReview } from "../lifecycle/sensitive-review";
import {
  countByKind,
  findKnownValues,
  mergeFindings,
  type ScanFinding,
  scanText,
} from "../lifecycle/sensitive-scan";
import { StreamUnmasker } from "../lifecycle/stream-unmasker";
import {
  argumentsToRun,
  type LoopMessage,
  type ModelTurn,
  runToolLoop,
  type ToolCall,
} from "../lifecycle/tool-loop";

/** The model of a chat while no model is available. */
export const NO_MODEL = "";
const NEW_CHAT_TITLE = "New chat";
const NEW_PROJECT_NAME = "New project";

/** Which providers have a credential: a signed-in account or a saved API key. */
export interface Connections {
  openai: boolean;
  gemini: boolean;
  claude: boolean;
}

/** Which projects and folders are open in the sidebar; kept between runs. */
export interface OpenState {
  projectIds: string[];
  folderIds: string[];
}

export interface OpenStateStorage {
  /** What was saved, or null when nothing was (then every project starts open). */
  load(): OpenState | null;
  save(state: OpenState): void;
}

/** What the lifecycle needs from the outside: the vaults and the saved masking switch. */
export interface Lifecycle {
  registry: VaultRegistry;
  maskingEnabled: boolean;
  saveMaskingEnabled?(enabled: boolean): void;
  /** The local model that helps to mask, read on every send; `null` when it is off. */
  localModel?(): LocalModelMasking | null;
  /** The rules of the built-in masker, read on every send. */
  maskingRules?(): readonly MaskingRule[];
  /** Runs a built-in tool with the real arguments (JSON text). Only called after approval. */
  runTool?(name: string, argumentsJson: string): Promise<string>;
  /** How many model calls one answer may take before the tool loop stops. */
  maxToolRounds?: number;
  /** Asks where to save an export (the system save window); null when the user cancels. */
  choosePath?(suggestedName: string): Promise<string | null>;
  /** Where the open and closed state of the sidebar tree is kept. */
  openState?: OpenStateStorage;
}

/** A tool call that waits for the user: the form the model used and the real form. */
export interface ToolApproval {
  name: string;
  maskedArguments: unknown;
  realArguments: unknown;
}

const DEFAULT_MAX_TOOL_ROUNDS = 8;

export type SettingsTab = "connections" | "masking" | "tools" | "tags" | "appearance";

/** The parts of the Tools settings tab. */
export type ToolsTab = "ssh" | "mcp" | "web";

/** What an export dialog is about. */
export type ExportTarget = { kind: "chat" | "folder" | "project"; id: string };

/** The project or folder the user is working in: a new chat starts there. */
export type Place = { kind: "project"; id: string } | { kind: "folder"; id: string };

export interface AppState {
  projects: Project[];
  folders: Folder[];
  tags: Tag[];
  chatTags: ChatTag[];
  chats: Chat[];
  models: Model[];
  connections: Connections;
  /** Whether sensitive values are masked before a request leaves the machine. */
  maskingEnabled: boolean;
  /** The placeholders of each chat as (token, real value), for the masking views. */
  vaultByChat: Record<string, [string, string][]>;
  activeChatId: string | null;
  view: "chat" | "settings" | "project";
  settingsTab: SettingsTab;
  toolsTab: ToolsTab;
  /** Whether an open settings form has changes that are not saved. */
  unsavedForm: boolean;
  /** Where the user wants to go while a form has unsaved changes; the dialog asks about it. */
  pendingLeave: (() => void) | null;
  activeProjectId: string | null;
  expandedProjectIds: string[];
  expandedFolderIds: string[];
  selectedPlace: Place | null;
  searchQuery: string;
  /** The tags a chat must all have to be listed. */
  tagFilter: string[];
  /** Chats matching the current search, or null when no search is active. */
  matchingChatIds: string[] | null;
  error: string | null;
  /** Where the last export was saved; shown until dismissed. */
  exportNotice: string | null;
  exportTarget: ExportTarget | null;
  /** How far a running folder or project export is; null when none runs. */
  exportProgress: { done: number; total: number } | null;
  messagesByChat: Record<string, ChatMessage[]>;
  /** The files waiting to be sent with the next message, per chat. */
  attachmentsByChat: Record<string, Attachment[]>;
  /** Why files were refused in the last add (shown next to the chips). */
  attachmentErrors: string[];
  /** The chat whose answer is streaming right now, if any. */
  streamingChatId: string | null;
  /** The tool call waiting for the user's decision, if any. */
  pendingApproval: ToolApproval | null;
  /** The check of the waiting files before a send; the dialog shows it. */
  pendingReview: SensitiveReview | null;
  answerApproval(approved: boolean): void;
  load(): Promise<void>;
  /** Reloads the model list, e.g. after signing in or out. */
  refreshModels(): Promise<void>;
  setMaskingEnabled(enabled: boolean): void;
  loadVault(chatId: string): Promise<void>;
  newChat(): Promise<void>;
  openChat(id: string): void;
  openSettings(): void;
  setSettingsTab(tab: SettingsTab): void;
  setToolsTab(tab: ToolsTab): void;
  setUnsavedForm(unsaved: boolean): void;
  /** Runs `action`, which closes the open form; with unsaved changes the user is asked first. */
  leaveForm(action: () => void): void;
  /** The answer to that question: go on without the changes, or stay in the form. */
  answerLeave(discard: boolean): void;
  openProject(id: string): void;
  createProject(): Promise<void>;
  deleteProject(id: string): Promise<void>;
  saveProject(project: Project): Promise<void>;
  setModel(chatId: string, model: string): Promise<void>;
  toggleProject(id: string): void;
  toggleFolder(id: string): void;
  /** Selects the project or folder a new chat starts in; null for none. */
  selectPlace(place: Place | null): void;
  /** Makes a tag; when `chatId` is given the chat gets it too. */
  createTag(name: string, color: string, chatId?: string): Promise<boolean>;
  /** Answers whether the tag was saved, like `createTag`. */
  updateTag(id: string, name: string, color: string): Promise<boolean>;
  /** Deletes a tag and takes it off every chat. */
  deleteTag(id: string): Promise<void>;
  addChatTag(chatId: string, tagId: string): Promise<void>;
  removeChatTag(chatId: string, tagId: string): Promise<void>;
  /** Shows a message in the error bar. */
  showError(message: string): void;
  createFolder(name: string, parentId: string | null, projectId: string | null): Promise<void>;
  renameFolder(id: string, name: string): Promise<void>;
  /** Moves a folder into another folder, or to the top of a project (or of the standalone chats). */
  moveFolder(id: string, parentId: string | null, projectId: string | null): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  /** Sorts a chat into a folder, or takes it out of its folder with null. */
  setChatFolder(chatId: string, folderId: string | null): Promise<void>;
  togglePinned(id: string): Promise<void>;
  moveChat(id: string, projectId: string | null): Promise<void>;
  renameChat(id: string, title: string): Promise<void>;
  deleteChat(id: string): Promise<void>;
  setSearch(query: string): Promise<void>;
  toggleTagFilter(tagId: string): void;
  /** Clears the search text and the tag filter. */
  clearFilter(): Promise<void>;
  loadMessages(chatId: string): Promise<void>;
  /** Attaches files to the open chat; a refused file adds its reason, the others still attach. */
  addFiles(files: File[]): Promise<void>;
  removeAttachment(id: string): Promise<void>;
  clearAttachmentErrors(): void;
  /** Saves a chat where the user chooses; "cancelled" when the save window is closed. */
  exportChat(chatId: string, options: ExportOptions): Promise<"saved" | "cancelled">;
  /** Saves a whole folder or project as a ZIP where the user chooses. */
  exportPlace(place: Place, options: ExportOptions): Promise<"saved" | "cancelled">;
  /** The chat, folder or project whose export dialog is open. */
  openExport(target: ExportTarget): void;
  closeExport(): void;
  clearExportNotice(): void;
  /** Checks the waiting files for private values; "cancel" when the user stops the send. */
  reviewFiles(): Promise<ReviewDecision>;
  answerReview(decision: ReviewDecision): void;
  /** Checks the waiting files, then sends; false when the user cancelled (the message stays). */
  sendWithReview(text: string): Promise<boolean>;
  sendMessage(text: string): Promise<void>;
  stopStreaming(): void;
}

/** Builds the application store on top of a storage API, so tests can use an in-memory fake. */
export function createAppStore(api: ChatApi, streamer: ReplyStreamer, lifecycle?: Lifecycle) {
  return createStore<AppState>()((set, get) => {
    /** Answers whether the action succeeded; the reason for a failure goes to the error bar. */
    async function attempt(action: () => Promise<void>): Promise<boolean> {
      try {
        await action();
        set({ error: null });
        return true;
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
        return false;
      }
    }

    async function run(action: () => Promise<void>): Promise<void> {
      await attempt(action);
    }

    // Calls that arrive while a load is running share it, so a double start (React StrictMode in
    // development) cannot create two starting chats.
    let loading: Promise<void> | null = null;

    let streamController: AbortController | null = null;
    let resolveApproval: ((approved: boolean) => void) | null = null;

    function askApproval(approval: ToolApproval): Promise<boolean> {
      return new Promise((resolve) => {
        resolveApproval = resolve;
        set({ pendingApproval: approval });
      });
    }

    function settleApproval(approved: boolean) {
      const resolve = resolveApproval;
      resolveApproval = null;
      if (get().pendingApproval) set({ pendingApproval: null });
      resolve?.(approved);
    }

    function setMessages(chatId: string, messages: ChatMessage[]) {
      set({ messagesByChat: { ...get().messagesByChat, [chatId]: messages } });
    }

    function replaceDraft(chatId: string, replacement: ChatMessage | null) {
      const others = (get().messagesByChat[chatId] ?? []).filter((message) => !message.streaming);
      setMessages(chatId, replacement ? [...others, replacement] : others);
    }

    const onlyEnabled = (model: Model) => isModelEnabled(model.id);

    type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
    const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
      promise.then(
        (value) => ({ ok: true, value }),
        (error: unknown) => ({ ok: false, error }),
      );

    const noAccount = Promise.resolve({ clientConfigured: false, signedIn: false, email: null });

    async function loadConnections(): Promise<Connections> {
      // each source on its own: a failing keychain read for one provider must not hide the others
      // providers that are switched off are not looked up, so the keychain is not asked about them
      const offered = enabledProviders();
      const skipped = Promise.resolve(false);
      const [openaiAccount, openaiKey, googleAccount, geminiKey, claudeKey] = await Promise.all([
        settle(api.oauthStatus()),
        settle(api.hasApiKey("openai")),
        settle(offered.includes("gemini") ? api.googleStatus() : noAccount),
        settle(offered.includes("gemini") ? api.hasApiKey("google") : skipped),
        settle(offered.includes("claude") ? api.hasApiKey("anthropic") : skipped),
      ]);
      const signedIn = (account: typeof openaiAccount | typeof googleAccount) =>
        account.ok && account.value.signedIn;
      const hasKey = (key: typeof openaiKey) => key.ok && key.value;
      return {
        openai: signedIn(openaiAccount) || hasKey(openaiKey),
        gemini: signedIn(googleAccount) || hasKey(geminiKey),
        claude: hasKey(claudeKey),
      };
    }

    /** The place a chat sits in: its folder, else its project, else none. */
    function placeOfChat(chat: Chat | undefined): Place | null {
      if (chat?.folderId) return { kind: "folder", id: chat.folderId };
      if (chat?.projectId) return { kind: "project", id: chat.projectId };
      return null;
    }

    /**
     * Asks the model for a title after the first answer. It goes the same way as a message (masked
     * out, restored in; a local chat asks the local model) and never shows an error: when it fails the
     * chat keeps its title and the next answer tries again.
     */
    async function makeTitle(chatId: string, firstUserText: string, answer: string) {
      const chat = get().chats.find((item) => item.id === chatId);
      if (!chat || chat.titleSource !== "default") return;
      try {
        const local = isLocalModel(chat.model);
        const vault = lifecycle ? await lifecycle.registry.vaultFor(chatId) : null;
        const exchange = [
          { role: "user" as const, text: firstUserText },
          { role: "assistant" as const, text: answer },
        ];
        const messages: OutboundMessage[] = vault
          ? await buildOutbound({
              history: exchange,
              vault,
              maskingEnabled: get().maskingEnabled && !local,
              localModel: local ? null : (lifecycle?.localModel?.() ?? null),
              rules: lifecycle?.maskingRules?.(),
            })
          : exchange.map(({ role, text }) => ({ role, content: text }));
        messages.push({ role: "user", content: TITLE_INSTRUCTION });
        const unmasker = vault ? new StreamUnmasker(vault) : null;
        let reply = "";
        await streamer.stream(
          { chatId, history: [], outbound: { messages, withoutTools: true } },
          new AbortController().signal,
          (delta) => {
            reply += unmasker ? unmasker.push(delta) : delta;
          },
        );
        if (unmasker) reply += unmasker.end();
        const title = cleanTitle(reply);
        if (title === "") return;
        if (await api.setAutoTitle(chatId, title)) await refreshChats();
      } catch {
        // a missing title is not worth an error; the next answer tries again
      }
    }

    // what the user chose for a file that was checked: send it as it is, or (the default) masked
    const fileMode = new Map<string, "raw" | "masked">();
    const fileFindings = new Map<string, ScanFinding[]>();
    let reviewDecision: ((decision: ReviewDecision) => void) | null = null;
    let reviewScan: AbortController | null = null;

    function settleReview(decision: ReviewDecision) {
      reviewScan?.abort();
      reviewScan = null;
      reviewDecision?.(decision);
      reviewDecision = null;
      if (get().pendingReview) set({ pendingReview: null });
    }

    // what was read from the attached files, so a later request does not read them again
    const fileContents = new Map<string, FileContent>();

    async function contentOf(file: Attachment): Promise<FileContent> {
      const known = fileContents.get(file.id);
      if (known) return known;
      const content: FileContent =
        file.kind === "image"
          ? { id: file.id, name: file.name, image: await api.readAttachmentImage(file.id) }
          : await api.readAttachmentText(file.id).then((read) => ({
              id: file.id,
              name: file.name,
              text: read.text,
              ...(read.note ? { note: read.note } : {}),
            }));
      fileContents.set(file.id, content);
      return content;
    }

    /** The files of every message of the history, read; a file that cannot be read stops the request. */
    async function filesOfHistory(chatId: string, history: readonly { id: number }[]) {
      const sent = (get().attachmentsByChat[chatId] ?? []).filter(
        (item) => item.messageId !== null,
      );
      const byMessage = new Map<number, FileContent[]>();
      for (const message of history) {
        const mine = sent.filter((item) => item.messageId === message.id);
        if (mine.length > 0) byMessage.set(message.id, await Promise.all(mine.map(contentOf)));
      }
      return byMessage;
    }

    /** A chat that has no model gets the first available one as soon as there is one. */
    async function giveFirstModelTo(chatId: string | null) {
      const chat = get().chats.find((item) => item.id === chatId);
      const first = get().models[0];
      if (chat && chat.model === NO_MODEL && first) await get().setModel(chat.id, first.id);
    }

    async function refreshChats() {
      set({ chats: await api.listChats() });
    }

    async function refreshFolders() {
      // a folder move can change the project of chats, so both lists are read again
      const [folders, chats] = await Promise.all([api.listFolders(), api.listChats()]);
      set({ folders, chats });
    }

    /** The open projects and folders: what was saved (without what no longer exists) or all projects. */
    function restoreOpenState(projects: Project[], folders: Folder[]) {
      const saved = lifecycle?.openState?.load() ?? null;
      if (!saved) {
        return { expandedProjectIds: projects.map((project) => project.id), expandedFolderIds: [] };
      }
      return {
        expandedProjectIds: saved.projectIds.filter((id) => projects.some((p) => p.id === id)),
        expandedFolderIds: saved.folderIds.filter((id) => folders.some((f) => f.id === id)),
      };
    }

    function saveOpenState() {
      lifecycle?.openState?.save({
        projectIds: get().expandedProjectIds,
        folderIds: get().expandedFolderIds,
      });
    }

    function openFolder(id: string | null) {
      // a folder opens with the folders above it, so what was just moved or made can be seen
      const folders = get().folders;
      const open = new Set(get().expandedFolderIds);
      let current = id === null ? undefined : folders.find((folder) => folder.id === id);
      while (current) {
        open.add(current.id);
        current = folders.find((folder) => folder.id === current?.parentId);
      }
      set({ expandedFolderIds: [...open] });
    }

    function leaveForm(action: () => void) {
      if (get().unsavedForm) set({ pendingLeave: action });
      else action();
    }

    /** `leaveForm` for an action that takes time: resolves when it is done, or when it has to wait. */
    async function leaveFormFor(action: () => Promise<void>) {
      if (get().unsavedForm) set({ pendingLeave: () => void action() });
      else await action();
    }

    return {
      projects: [],
      folders: [],
      tags: [],
      chatTags: [],
      chats: [],
      models: [],
      connections: { openai: false, gemini: false, claude: false },
      maskingEnabled: lifecycle?.maskingEnabled ?? false,
      vaultByChat: {},
      activeChatId: null,
      view: "chat",
      settingsTab: "connections",
      toolsTab: "ssh",
      unsavedForm: false,
      pendingLeave: null,
      activeProjectId: null,
      expandedProjectIds: [],
      expandedFolderIds: [],
      selectedPlace: null,
      searchQuery: "",
      tagFilter: [],
      matchingChatIds: null,
      error: null,
      exportNotice: null,
      exportTarget: null,
      exportProgress: null,
      messagesByChat: {},
      attachmentsByChat: {},
      attachmentErrors: [],
      streamingChatId: null,
      pendingApproval: null,
      pendingReview: null,

      answerApproval: (approved) => settleApproval(approved),

      load: () => {
        loading ??= run(async () => {
          const [projects, folders, tags, chatTags, chats, modelResult, connections] =
            await Promise.all([
              api.listProjects(),
              api.listFolders(),
              api.listTags(),
              api.listChatTags(),
              api.listChats(),
              settle(api.listModels(enabledProviders())),
              loadConnections(),
            ]);
          const models = modelResult.ok ? modelResult.value.filter(onlyEnabled) : [];
          set({
            projects,
            folders,
            tags,
            chatTags,
            chats,
            models,
            connections,
            activeChatId: chats[0]?.id ?? null,
            selectedPlace: placeOfChat(chats[0]),
            ...restoreOpenState(projects, folders),
          });
          if (chats.length === 0) await get().newChat();
          await giveFirstModelTo(get().activeChatId);
          // shown after the load, so the rest of the app still opens when only the models fail
          if (!modelResult.ok) throw modelResult.error;
        }).finally(() => {
          loading = null;
        });
        return loading;
      },

      refreshModels: () =>
        run(async () => {
          const [allModels, connections] = await Promise.all([
            api.listModels(enabledProviders()),
            loadConnections(),
          ]);
          const models = allModels.filter(onlyEnabled);
          set({ models, connections });
          const active = get().chats.find((chat) => chat.id === get().activeChatId);
          const first = models[0];
          // a local chat is never moved to a cloud model, even while Ollama cannot be reached
          if (
            active &&
            first &&
            !isLocalModel(active.model) &&
            !models.some((model) => model.id === active.model)
          ) {
            await get().setModel(active.id, first.id);
          }
          await giveFirstModelTo(get().activeChatId);
        }),

      setMaskingEnabled: (enabled) => {
        set({ maskingEnabled: enabled });
        lifecycle?.saveMaskingEnabled?.(enabled);
      },

      loadVault: (chatId) =>
        run(async () => {
          if (!lifecycle) return;
          const vault = await lifecycle.registry.vaultFor(chatId);
          set({ vaultByChat: { ...get().vaultByChat, [chatId]: vault.entries() } });
        }),

      newChat: () =>
        leaveFormFor(() =>
          run(async () => {
            // a place that was deleted meanwhile is not used
            const place = get().selectedPlace;
            const folder =
              place?.kind === "folder"
                ? get().folders.find((item) => item.id === place.id)
                : undefined;
            const project =
              place?.kind === "project"
                ? get().projects.find((item) => item.id === place.id)
                : undefined;
            const chat = await api.createChat(
              NEW_CHAT_TITLE,
              project?.id ?? null,
              get().models[0]?.id ?? NO_MODEL,
              folder?.id ?? null,
            );
            set({
              chats: [chat, ...get().chats],
              activeChatId: chat.id,
              view: "chat",
              selectedPlace: placeOfChat(chat),
            });
            // the place opens in the tree so the new chat can be seen
            openFolder(chat.folderId);
            const open = get().expandedProjectIds;
            if (chat.projectId && !open.includes(chat.projectId)) {
              set({ expandedProjectIds: [...open, chat.projectId] });
            }
            saveOpenState();
          }),
        ),

      openChat: (id) =>
        leaveForm(() => {
          set({
            activeChatId: id,
            view: "chat",
            selectedPlace: placeOfChat(get().chats.find((chat) => chat.id === id)),
          });
          void giveFirstModelTo(id);
        }),

      selectPlace: (place) => set({ selectedPlace: place }),

      openSettings: () => set({ view: "settings" }),

      setSettingsTab: (tab) => {
        if (tab !== get().settingsTab) leaveForm(() => set({ settingsTab: tab }));
      },

      setToolsTab: (tab) => {
        if (tab !== get().toolsTab) leaveForm(() => set({ toolsTab: tab }));
      },

      setUnsavedForm: (unsaved) => set({ unsavedForm: unsaved }),

      leaveForm,

      answerLeave: (discard) => {
        const leave = get().pendingLeave;
        set({ pendingLeave: null });
        // `unsavedForm` is cleared by the form itself when it closes
        if (discard) leave?.();
      },

      openProject: (id) => leaveForm(() => set({ view: "project", activeProjectId: id })),

      createProject: () =>
        leaveFormFor(() =>
          run(async () => {
            const project = await api.createProject(
              NEW_PROJECT_NAME,
              "",
              get().models[0]?.id ?? NO_MODEL,
            );
            set({
              projects: [...get().projects, project],
              expandedProjectIds: [...get().expandedProjectIds, project.id],
              view: "project",
              activeProjectId: project.id,
            });
          }),
        ),

      deleteProject: (id) =>
        run(async () => {
          await api.deleteProject(id);
          const closing = get().view === "project" && get().activeProjectId === id;
          const place = get().selectedPlace;
          set({
            projects: get().projects.filter((project) => project.id !== id),
            expandedProjectIds: get().expandedProjectIds.filter((open) => open !== id),
            selectedPlace: place?.kind === "project" && place.id === id ? null : place,
            ...(closing ? { view: "chat" as const, activeProjectId: null } : {}),
          });
          saveOpenState();
        }),

      saveProject: (project) =>
        run(async () => {
          await api.updateProject(project);
          set({
            projects: get().projects.map((item) => (item.id === project.id ? project : item)),
          });
        }),

      setModel: (chatId, model) =>
        run(async () => {
          await api.setChatModel(chatId, model);
          await refreshChats();
        }),

      toggleProject: (id) => {
        const expanded = get().expandedProjectIds;
        set({
          expandedProjectIds: expanded.includes(id)
            ? expanded.filter((projectId) => projectId !== id)
            : [...expanded, id],
        });
        saveOpenState();
      },

      createTag: (name, color, chatId) =>
        attempt(async () => {
          const tag = await api.createTag(name, color);
          if (chatId) await api.addChatTag(chatId, tag.id);
          set({ tags: await api.listTags(), chatTags: await api.listChatTags() });
        }),

      updateTag: (id, name, color) =>
        attempt(async () => {
          await api.updateTag(id, name, color);
          set({ tags: await api.listTags() });
        }),

      deleteTag: (id) =>
        run(async () => {
          await api.deleteTag(id);
          set({ tagFilter: get().tagFilter.filter((chosen) => chosen !== id) });
          set({ tags: await api.listTags(), chatTags: await api.listChatTags() });
        }),

      addChatTag: (chatId, tagId) =>
        run(async () => {
          await api.addChatTag(chatId, tagId);
          set({ chatTags: await api.listChatTags() });
        }),

      removeChatTag: (chatId, tagId) =>
        run(async () => {
          await api.removeChatTag(chatId, tagId);
          set({ chatTags: await api.listChatTags() });
        }),

      showError: (message) => set({ error: message }),

      toggleFolder: (id) => {
        const expanded = get().expandedFolderIds;
        set({
          expandedFolderIds: expanded.includes(id)
            ? expanded.filter((folderId) => folderId !== id)
            : [...expanded, id],
        });
        saveOpenState();
      },

      createFolder: (name, parentId, projectId) =>
        run(async () => {
          const folder = await api.createFolder(name, parentId, projectId);
          await refreshFolders();
          openFolder(folder.parentId);
          const open = get().expandedProjectIds;
          if (folder.projectId && !open.includes(folder.projectId)) {
            set({ expandedProjectIds: [...open, folder.projectId] });
          }
          saveOpenState();
        }),

      renameFolder: (id, name) =>
        run(async () => {
          await api.renameFolder(id, name);
          await refreshFolders();
        }),

      moveFolder: (id, parentId, projectId) =>
        run(async () => {
          await api.moveFolder(id, parentId, projectId);
          await refreshFolders();
          openFolder(parentId);
          const open = get().expandedProjectIds;
          const target = parentId
            ? get().folders.find((folder) => folder.id === parentId)?.projectId
            : projectId;
          if (target && !open.includes(target)) set({ expandedProjectIds: [...open, target] });
          saveOpenState();
        }),

      deleteFolder: (id) =>
        run(async () => {
          await api.deleteFolder(id);
          await refreshFolders();
          set({ expandedFolderIds: get().expandedFolderIds.filter((open) => open !== id) });
          saveOpenState();
        }),

      setChatFolder: (chatId, folderId) =>
        run(async () => {
          await api.setChatFolder(chatId, folderId);
          await refreshFolders();
          openFolder(folderId);
          saveOpenState();
        }),

      togglePinned: (id) =>
        run(async () => {
          const chat = get().chats.find((candidate) => candidate.id === id);
          if (!chat) return;
          await api.setPinned(id, !chat.pinned);
          await refreshChats();
        }),

      moveChat: (id, projectId) =>
        run(async () => {
          await api.moveChat(id, projectId);
          await refreshChats();
          if (projectId && !get().expandedProjectIds.includes(projectId)) {
            set({ expandedProjectIds: [...get().expandedProjectIds, projectId] });
            saveOpenState();
          }
        }),

      renameChat: (id, title) =>
        run(async () => {
          const trimmed = title.trim();
          if (trimmed === "") throw new Error("A chat title cannot be empty.");
          await api.renameChat(id, trimmed);
          await refreshChats();
        }),

      deleteChat: (id) =>
        run(async () => {
          if (get().streamingChatId === id) streamController?.abort();
          await api.deleteChat(id);
          await refreshChats();
          if (get().activeChatId !== id) return;
          const next = get().chats[0];
          if (next) set({ activeChatId: next.id });
          else await get().newChat();
        }),

      setSearch: (query) =>
        run(async () => {
          set({ searchQuery: query });
          if (query.trim() === "") {
            set({ matchingChatIds: null });
            return;
          }
          const ids = await api.searchChatIds(query.trim());
          // ignore a slow answer for a query the user has already replaced
          if (get().searchQuery === query) set({ matchingChatIds: ids });
        }),

      toggleTagFilter: (tagId) => {
        const chosen = get().tagFilter;
        set({
          tagFilter: chosen.includes(tagId)
            ? chosen.filter((id) => id !== tagId)
            : [...chosen, tagId],
        });
      },

      clearFilter: () =>
        get()
          .setSearch("")
          .then(() => set({ tagFilter: [] })),

      addFiles: async (files) => {
        const chatId = get().activeChatId;
        if (!chatId) return;
        const errors: string[] = [];
        for (const file of files) {
          try {
            const added = await api.addAttachment(chatId, file.name, await file.arrayBuffer());
            set({
              attachmentsByChat: {
                ...get().attachmentsByChat,
                [chatId]: [...(get().attachmentsByChat[chatId] ?? []), added],
              },
            });
          } catch (error) {
            errors.push(error instanceof Error ? error.message : String(error));
          }
        }
        set({ attachmentErrors: errors });
      },

      removeAttachment: (id) =>
        run(async () => {
          await api.removeAttachment(id);
          const next: Record<string, Attachment[]> = {};
          for (const [chatId, items] of Object.entries(get().attachmentsByChat)) {
            next[chatId] = items.filter((item) => item.id !== id);
          }
          set({ attachmentsByChat: next });
        }),

      clearAttachmentErrors: () => set({ attachmentErrors: [] }),

      clearExportNotice: () => set({ exportNotice: null }),
      openExport: (target) => set({ exportTarget: target }),
      closeExport: () => set({ exportTarget: null }),

      exportPlace: async (place, options) => {
        try {
          const state = get();
          const project =
            place.kind === "project" ? state.projects.find((p) => p.id === place.id) : null;
          const folder =
            place.kind === "folder" ? state.folders.find((f) => f.id === place.id) : null;
          const name = project?.name ?? folder?.name;
          if (name === undefined) return "cancelled";
          // the folders below the place, and the chats in the place or below it
          const inside = new Set<string>();
          if (folder) {
            const queue = [folder.id];
            for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
              for (const child of state.folders.filter((f) => f.parentId === id)) {
                inside.add(child.id);
                queue.push(child.id);
              }
            }
          }
          const folders = project
            ? state.folders.filter((f) => f.projectId === project.id)
            : state.folders.filter((f) => inside.has(f.id));
          const chats = project
            ? state.chats.filter((chat) => chat.projectId === project.id)
            : state.chats.filter(
                (chat) =>
                  chat.folderId !== null &&
                  (chat.folderId === folder?.id || inside.has(chat.folderId)),
              );
          const rules = lifecycle?.maskingRules?.() ?? DEFAULT_RULES;
          const built = await buildTreeExport(
            {
              name,
              kind: place.kind,
              folders,
              rootFolderId: folder?.id ?? null,
              chats: chats.map((chat) => ({
                chat,
                tags: state.chatTags
                  .filter((link) => link.chatId === chat.id)
                  .flatMap((link) => state.tags.filter((tag) => tag.id === link.tagId)),
                load: async () => {
                  const [messages, attachments] = await Promise.all([
                    api.listMessages(chat.id),
                    api.listAttachments(chat.id),
                  ]);
                  const vault = lifecycle ? await lifecycle.registry.vaultFor(chat.id) : null;
                  if (options.masked && !vault) throw new Error("a chat has no vault to mask with");
                  return {
                    messages,
                    attachments,
                    textOf: async (file) => (await api.readAttachmentText(file.id)).text,
                    masking: { vault: vault as MaskVault, rules },
                  };
                },
              })),
              exportedAt: new Date(),
              rules,
              onProgress: (done, total) => set({ exportProgress: { done, total } }),
            },
            options,
          );
          const target = await lifecycle?.choosePath?.(built.fileName);
          if (!target) return "cancelled";
          await api.writeExport(target, built.entries, true);
          set({ exportNotice: `Saved to ${target}`, error: null });
          return "saved";
        } catch (error) {
          set({ error: error instanceof Error ? error.message : String(error) });
          return "cancelled";
        } finally {
          set({ exportProgress: null });
        }
      },

      exportChat: async (chatId, options) => {
        const chat = get().chats.find((item) => item.id === chatId);
        if (!chat) return "cancelled";
        try {
          const [messages, attachments] = await Promise.all([
            api.listMessages(chatId),
            api.listAttachments(chatId),
          ]);
          const vault = lifecycle ? await lifecycle.registry.vaultFor(chatId) : null;
          if (options.masked && !vault) throw new Error("the chat has no vault to mask with");
          const built = await buildChatExport(
            {
              chat,
              messages,
              attachments,
              textOf: async (file) => (await api.readAttachmentText(file.id)).text,
              masking: {
                vault: vault as MaskVault,
                rules: lifecycle?.maskingRules?.() ?? DEFAULT_RULES,
              },
              exportedAt: new Date(),
            },
            options,
          );
          const target = await lifecycle?.choosePath?.(built.fileName);
          if (!target) return "cancelled";
          await api.writeExport(target, built.entries, built.asZip);
          if (vault) await vault.flush();
          set({ exportNotice: `Saved to ${target}`, error: null });
          return "saved";
        } catch (error) {
          set({ error: error instanceof Error ? error.message : String(error) });
          return "cancelled";
        }
      },

      answerReview: (decision) => settleReview(decision),

      reviewFiles: async () => {
        const chatId = get().activeChatId;
        const chat = get().chats.find((item) => item.id === chatId);
        const waiting = (get().attachmentsByChat[chatId ?? ""] ?? []).filter(
          (item) => item.messageId === null,
        );
        if (!chat || waiting.length === 0) return "send";
        // with masking off, or for a chat that stays on this computer, nothing is scanned
        if (!get().maskingEnabled || isLocalModel(chat.model)) {
          for (const file of waiting) fileMode.set(file.id, "raw");
          return "send";
        }
        const tooBig = requestFilesTooBig(get().attachmentsByChat[chat.id] ?? []);
        if (tooBig) {
          set({ attachmentErrors: [tooBig] });
          return "cancel";
        }
        const controller = new AbortController();
        reviewScan = controller;
        const files: ReviewFile[] = [];
        let imagesChecked = 0;
        try {
          set({ pendingReview: { phase: "scanning", progress: null, files: [], canMask: false } });
          const decision = new Promise<ReviewDecision>((resolve) => {
            reviewDecision = resolve;
          });
          const scanning = (async () => {
            for (const file of waiting) {
              const content = await contentOf(file);
              if (content.image) {
                // the text in an image is read by the local vision model and scanned like any text
                const local = lifecycle?.localModel?.() ?? null;
                const limited = imagesChecked >= MAX_IMAGES_CHECKED;
                imagesChecked += 1;
                const read = limited ? null : await readImageText(content.image.data, local);
                const found =
                  read === null || controller.signal.aborted
                    ? null
                    : await scanText(read, {
                        maskingEnabled: true,
                        rules: lifecycle?.maskingRules?.() ?? DEFAULT_RULES,
                        local,
                        signal: controller.signal,
                      });
                if (controller.signal.aborted) return "cancel" as const;
                files.push({
                  name: file.name,
                  byKind: found?.byKind ?? [],
                  findings: found?.findings ?? [],
                  note:
                    (found
                      ? "The text in this image was read on this computer and checked. "
                      : limited
                        ? `Only the first ${MAX_IMAGES_CHECKED} images are checked; this one was not. `
                        : "This image could not be checked: no local vision model answered in time. ") +
                    "Text in an image cannot be masked, so it is sent as it is.",
                });
                continue;
              }
              if (content.note) {
                files.push({ name: file.name, byKind: [], findings: [], note: content.note });
                continue;
              }
              if (content.text === undefined) continue;
              const local = lifecycle?.localModel?.() ?? null;
              const result = await scanText(content.text, {
                maskingEnabled: true,
                rules: lifecycle?.maskingRules?.() ?? DEFAULT_RULES,
                local,
                signal: controller.signal,
                onProgress: (done, total) =>
                  set({
                    pendingReview: {
                      phase: "scanning",
                      progress: { done, total },
                      files: [],
                      canMask: false,
                    },
                  }),
              });
              if (result.cancelled) return "cancel" as const;
              // values the chat's vault knows would be masked silently: list them as well
              const known = lifecycle
                ? findKnownValues(
                    content.text,
                    (await lifecycle.registry.vaultFor(chat.id)).entries(),
                  )
                : [];
              const findings = mergeFindings(result.findings, known);
              fileFindings.set(file.id, findings);
              // without the local model (off, missing, too slow) only the rules looked: say so
              const modelDidNotCheck = !local || result.skippedParts > 0;
              if (findings.length > 0 || modelDidNotCheck) {
                files.push({
                  name: file.name,
                  byKind: countByKind(findings),
                  findings,
                  note: modelDidNotCheck
                    ? "The local model did not check this file, so only the masking rules did. Names, addresses and similar values may be in it."
                    : null,
                });
              }
            }
            return files.length === 0 ? ("none" as const) : ("ask" as const);
          })();
          const outcome = await Promise.race([scanning, decision]);
          if (outcome === "cancel") return "cancel";
          if (outcome === "none") {
            for (const file of waiting) fileMode.set(file.id, "masked");
            return "send";
          }
          set({
            pendingReview: {
              phase: "decide",
              progress: null,
              files,
              // an image cannot be masked, and without the local model the choice is only Cancel / Send
              canMask:
                lifecycle?.localModel?.() != null && files.every((item) => item.note === null),
            },
          });
          const chosen = await decision;
          for (const file of waiting) fileMode.set(file.id, chosen === "send" ? "raw" : "masked");
          return chosen;
        } catch (error) {
          set({ attachmentErrors: [error instanceof Error ? error.message : String(error)] });
          return "cancel";
        } finally {
          reviewScan = null;
          reviewDecision = null;
          set({ pendingReview: null });
        }
      },

      sendWithReview: async (text) => {
        if ((await get().reviewFiles()) === "cancel") return false;
        await get().sendMessage(text);
        return true;
      },

      loadMessages: (chatId) =>
        run(async () => {
          if (get().streamingChatId === chatId) return;
          const [messages, files] = await Promise.all([
            api.listMessages(chatId),
            api.listAttachments(chatId),
          ]);
          set({ attachmentsByChat: { ...get().attachmentsByChat, [chatId]: files } });
          setMessages(chatId, messages);
        }),

      sendMessage: async (text) => {
        const chatId = get().activeChatId;
        const trimmed = text.trim();
        if (!chatId || trimmed === "" || get().streamingChatId) return;
        // nothing is sent while no model is available
        if (get().chats.find((item) => item.id === chatId)?.model === NO_MODEL) return;

        // the waiting files are checked and read before anything is saved or sent
        const waiting = (get().attachmentsByChat[chatId] ?? []).filter(
          (item) => item.messageId === null,
        );
        const tooBig = requestFilesTooBig(get().attachmentsByChat[chatId] ?? []);
        if (tooBig) {
          set({ attachmentErrors: [tooBig] });
          return;
        }
        try {
          await Promise.all(waiting.map(contentOf));
        } catch (error) {
          set({ attachmentErrors: [error instanceof Error ? error.message : String(error)] });
          return;
        }

        let streamError: unknown = null;
        await run(async () => {
          const userMessage = await api.addMessage(chatId, "user", trimmed);
          if (waiting.length > 0) {
            await api.linkAttachments(
              waiting.map((item) => item.id),
              userMessage.id,
            );
            set({
              attachmentsByChat: {
                ...get().attachmentsByChat,
                [chatId]: (get().attachmentsByChat[chatId] ?? []).map((item) =>
                  waiting.some((w) => w.id === item.id)
                    ? { ...item, messageId: userMessage.id }
                    : item,
                ),
              },
              attachmentErrors: [],
            });
          }
          const history = [...(get().messagesByChat[chatId] ?? []), userMessage];

          // the user's message and the waiting answer appear at once, before the request is prepared
          const draft: ChatMessage = {
            id: -1,
            chatId,
            role: "assistant",
            text: "",
            streaming: true,
          };
          setMessages(chatId, [...history, draft]);
          set({ streamingChatId: chatId });
          const controller = new AbortController();
          streamController = controller;
          const aborted = new Promise<void>((resolve) =>
            controller.signal.addEventListener("abort", () => resolve()),
          );
          const finish = () => {
            streamController = null;
            set({ streamingChatId: null });
          };

          // a local chat stays on this computer, so there is nothing to mask and no local helper to ask
          const local = isLocalModel(get().chats.find((chat) => chat.id === chatId)?.model ?? "");

          // the request that leaves the machine: masked when masking is on, refused by a gate or sent
          let vault: MaskVault | null = null;
          let outbound:
            | {
                messages: OutboundMessage[];
                turnMessageId: number;
                images: { index: number; mime: string; data: string }[];
              }
            | undefined;
          try {
            vault = lifecycle ? await lifecycle.registry.vaultFor(chatId) : null;
            if (vault) {
              const filesByMessage = await filesOfHistory(chatId, history);
              const building = buildOutbound({
                history,
                vault,
                maskingEnabled: get().maskingEnabled && !local,
                localModel: local ? null : (lifecycle?.localModel?.() ?? null),
                rules: lifecycle?.maskingRules?.(),
              });
              building.catch(() => undefined); // a failure after Stop must not become unhandled
              // Stop works while the request is still being prepared (the local model may be slow)
              const messages = await Promise.race([building, aborted.then(() => null)]);
              if (messages) {
                const masking = get().maskingEnabled && !local;
                const rules = lifecycle?.maskingRules?.() ?? DEFAULT_RULES;
                const withFiles = appendFiles(messages, history, filesByMessage, (file) =>
                  !masking || fileMode.get(file.id) === "raw" || file.text === undefined
                    ? (file.text ?? "")
                    : maskFileText(
                        file.text,
                        fileFindings.get(file.id) ?? [],
                        rules,
                        vault as MaskVault,
                      ),
                );
                outbound = {
                  messages: withFiles.messages,
                  turnMessageId: userMessage.id,
                  images: withFiles.images,
                };
              }
            }
          } catch (error) {
            replaceDraft(chatId, null); // the message is saved and shown, but nothing was sent
            finish();
            throw error;
          }
          if (vault) set({ vaultByChat: { ...get().vaultByChat, [chatId]: vault.entries() } });
          if (controller.signal.aborted) {
            replaceDraft(chatId, null); // stopped while the request was being prepared: nothing is sent
            finish();
            return;
          }
          const unmasker = vault ? new StreamUnmasker(vault) : null;

          let received = "";
          const onDelta = (delta: string) => {
            if (controller.signal.aborted) return;
            received += unmasker ? unmasker.push(delta) : delta;
            replaceDraft(chatId, { ...draft, text: received });
          };
          // one request to the model; the tool calls it makes come back with the turn
          const callModel = async (messages: LoopMessage[]): Promise<ModelTurn> => {
            if (controller.signal.aborted) throw new Error("Stopped.");
            const toolCalls: ToolCall[] = [];
            await streamer.stream(
              {
                chatId,
                history,
                outbound: outbound
                  ? {
                      messages: messages.map(toOutboundMessage),
                      turnMessageId: userMessage.id,
                      images: outbound.images,
                    }
                  : undefined,
              },
              controller.signal,
              onDelta,
              (call) =>
                toolCalls.push({ id: call.id, name: call.name, arguments: parseArguments(call) }),
            );
            return { text: "", toolCalls };
          };
          const streaming: Promise<unknown> =
            outbound && vault
              ? runToolLoop(outbound.messages.map(toLoopMessage), {
                  callModel,
                  runTool: (name, args) =>
                    lifecycle?.runTool?.(name, JSON.stringify(args)) ??
                    Promise.reject(new Error("Tools are not available.")),
                  approve: (call) =>
                    askApproval({
                      name: call.name,
                      maskedArguments: call.arguments,
                      realArguments: argumentsToRun(call, vault),
                    }),
                  vault,
                  maxIterations: lifecycle?.maxToolRounds ?? DEFAULT_MAX_TOOL_ROUNDS,
                  rules: lifecycle?.maskingRules?.(),
                })
              : callModel([]);
          streaming.catch(() => undefined); // a failure after Stop must not become unhandled

          try {
            await Promise.race([streaming, aborted]);
          } catch (error) {
            streamError = error;
          }
          settleApproval(false); // Stop (or a failure) while a call waits for the user ends the wait

          // a placeholder that never completed is shown as it came
          if (unmasker) received += unmasker.end();

          // Keep and save whatever arrived, also after Stop or a failure.
          try {
            if (received === "") replaceDraft(chatId, null);
            else replaceDraft(chatId, await api.addMessage(chatId, "assistant", received));
          } finally {
            finish();
          }
          // the first answer names the chat, as long as the title is still the starting one
          if (!streamError && !controller.signal.aborted && received !== "") {
            void makeTitle(chatId, trimmed, received);
          }
          if (streamError) throw streamError;
        });
      },

      stopStreaming: () => streamController?.abort(),
    };
  });
}

function toLoopMessage(message: OutboundMessage): LoopMessage {
  return {
    role: message.role as LoopMessage["role"],
    content: message.content,
  };
}

function toOutboundMessage(message: LoopMessage): OutboundMessage {
  return {
    role: message.role,
    content: message.content,
    ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
    ...(message.toolCalls
      ? {
          toolCalls: message.toolCalls.map((call) => ({
            id: call.id,
            name: call.name,
            arguments: JSON.stringify(call.arguments),
          })),
        }
      : {}),
  };
}

function parseArguments(call: { arguments: string }): unknown {
  try {
    return JSON.parse(call.arguments);
  } catch {
    return {};
  }
}

export type AppStore = ReturnType<typeof createAppStore>;
