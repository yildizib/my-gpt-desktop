import { createStore } from "zustand/vanilla";
import type {
  Attachment,
  Chat,
  ChatApi,
  ChatMessage,
  ChatTag,
  ChatUsage,
  Compaction,
  Folder,
  Model,
  Project,
  ReplyStreamer,
  SummarySegment,
  Tag,
  TokenUse,
} from "../lib/chat-types";
import { isLocalModel } from "../lib/local-models";
import { ALL_PROVIDERS } from "../lib/providers";
import {
  appendFiles,
  type FileContent,
  requestFilesTooBig,
} from "../lifecycle/attachments-outbound";
import { cleanTitle, TITLE_INSTRUCTION } from "../lifecycle/chat-title";
import {
  CONTEXT_LABEL,
  KEEP_SHARE,
  MERGE_INSTRUCTION,
  rollUpPlan,
  SUMMARY_INSTRUCTION,
  segmentCap,
  segmentHeading,
  splitDelta,
  triggerBudget,
  withCap,
  withSegments,
} from "../lifecycle/compaction";
import type { CompactionSettings } from "../lifecycle/compaction-settings";
import { DEFAULT_COMPACTION } from "../lifecycle/compaction-settings";
import {
  contextLimit,
  contextUse,
  estimateRequestTokens,
  estimateTokens,
} from "../lifecycle/context-budget";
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

/** A running compaction: its step, and its summary's length against the cap, 0 to 99. */
export interface CompactingState {
  phase: "summary" | "merge";
  percent: number;
}
const NEW_CHAT_TITLE = "New chat";
const NEW_PROJECT_NAME = "New project";
/** How many messages a page of a chat holds (E26-C11). */
export const PAGE_SIZE = 50;
/** A window longer than this is cut back to its last page at the bottom of the list (E26-C12). */
export const MAX_WINDOW = 300;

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
  /** The automatic compaction switch and its threshold, read on every send. */
  compaction?(): CompactionSettings;
  /** How many model calls one answer may take before the tool loop stops. */
  maxToolRounds?: number;
  /** Asks where to save an export (the system save window); null when the user cancels. */
  choosePath?(suggestedName: string): Promise<string | null>;
  /** Where the open and closed state of the sidebar tree is kept. */
  openState?: OpenStateStorage;
}

/** A tool call that waits for the user: the form the model used and the real form. */
export interface ToolApproval {
  id: string;
  /** The chat whose answer made the call. */
  chatId: string;
  name: string;
  maskedArguments: unknown;
  realArguments: unknown;
}

const DEFAULT_MAX_TOOL_ROUNDS = 8;

export type SettingsTab =
  "general" | "providers" | "masking" | "tools" | "tags" | "vault" | "appearance";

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
  /** The window of each open chat's messages: its last page, and the older pages scrolled to (E26-C11). */
  messagesByChat: Record<string, ChatMessage[]>;
  /** Whether a chat has messages older than its window, by chat. */
  hasOlderByChat: Record<string, boolean>;
  /** The files waiting to be sent with the next message, per chat. */
  attachmentsByChat: Record<string, Attachment[]>;
  /** Why files were refused in the last add, per chat (shown next to the chips). */
  attachmentErrorsByChat: Record<string, string[]>;
  /** The chats that are being answered right now, in the order they were asked. */
  answeringChatIds: string[];
  /** Why the last answer of a chat failed, by chat; kept until its next message or a dismissal. */
  answerErrors: Record<string, string>;
  /** The saved summary of the older messages, by chat. */
  /** The active summary segments of each chat read so far, oldest first (E26-C3). */
  summariesByChat: Record<string, SummarySegment[]>;
  /** The token use the provider reported, by chat: answers and compactions apart (E27-C3). */
  usageByChat: Record<string, ChatUsage>;
  /** Why the last `/compact` of a chat did not run (E26-C8). */
  compactNotes: Record<string, string>;
  /** The compaction running in a chat and how far its summary has come (E27-C9). */
  compactingByChat: Record<string, CompactingState>;
  /** The compactions of each chat from its loaded window on, shown as cards (E27-C10). */
  compactionsByChat: Record<string, Compaction[]>;
  /** The tool calls waiting for the user's decision, of all chats, the oldest first. */
  approvals: ToolApproval[];
  /** The first of them: the one the dialog shows. */
  pendingApproval: ToolApproval | null;
  /** The check of the waiting files before a send, per chat; the dialog shows the open chat's. */
  reviewByChat: Record<string, SensitiveReview>;
  /** What is typed but not sent, per chat, so it is still there after a look at another chat. */
  draftTexts: Record<string, string>;
  setDraftText(chatId: string, text: string): void;
  /** Answers the call with this id, or the first one; an id that no longer waits is ignored. */
  answerApproval(approved: boolean, id?: string): void;
  clearAnswerError(chatId: string): void;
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
  /** Reads the last page of a chat's messages (E26-C11). */
  loadMessages(chatId: string): Promise<void>;
  /** Adds the page before the window of a chat to its start (E26-C12). */
  loadOlder(chatId: string): Promise<void>;
  /** Cuts a window longer than `MAX_WINDOW` back to its last page (E26-C12). */
  trimMessages(chatId: string): void;
  /**
   * Summarizes the older messages of a chat now, whatever the threshold (`/compact`, E26-C7); the
   * instructions are added to the summary request of this run only (E26-C8).
   */
  compactNow(chatId: string, instructions?: string): Promise<void>;
  /** Ends the running compaction of a chat; what was not saved yet is dropped (E27-C9). */
  stopCompacting(chatId: string): void;
  /** Attaches files to the open chat; a refused file adds its reason, the others still attach. */
  addFiles(files: File[]): Promise<void>;
  removeAttachment(id: string): Promise<void>;
  clearAttachmentErrors(chatId: string): void;
  /** Saves a chat where the user chooses; "cancelled" when the save window is closed. */
  exportChat(chatId: string, options: ExportOptions): Promise<"saved" | "cancelled">;
  /** Saves a whole folder or project as a ZIP where the user chooses. */
  exportPlace(place: Place, options: ExportOptions): Promise<"saved" | "cancelled">;
  /** The chat, folder or project whose export dialog is open. */
  openExport(target: ExportTarget): void;
  closeExport(): void;
  clearExportNotice(): void;
  /** Checks the waiting files for private values; "cancel" when the user stops the send. */
  reviewFiles(chatId?: string | null): Promise<ReviewDecision>;
  answerReview(decision: ReviewDecision, chatId?: string | null): void;
  /** Checks the waiting files, then sends; false when the user cancelled (the message stays). */
  sendWithReview(text: string): Promise<boolean>;
  /** Sends to the given chat, or to the open one; ignored while that chat is being answered. */
  sendMessage(text: string, chatId?: string | null): Promise<void>;
  /** Stops the answer of the given chat, or of the open one. */
  stopStreaming(chatId?: string | null): void;
}

/** A copy of the record without the key; the same record when it is not there. */
function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const { [key]: _removed, ...rest } = record;
  return rest;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Builds the application store on top of a storage API, so tests can use an in-memory fake. */
/** Two token uses added; the first may be missing. */
function addUse(total: TokenUse | null, usage: TokenUse): TokenUse {
  return { input: (total?.input ?? 0) + usage.input, output: (total?.output ?? 0) + usage.output };
}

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

    // the running answers by chat; a chat is in here from the moment its message is sent
    const answers = new Map<string, AbortController>();
    // the chats whose older page is being read: one read at a time per chat
    const readingOlder = new Set<string>();
    // the running compactions by chat, each stopped on its own (E27-C9)
    const compacting = new Map<string, AbortController>();
    // how many messages were sent in a chat, so a read that began before a send can be told apart
    const turns = new Map<string, number>();
    // chats that are being deleted or are gone: their ending answer is not saved and not reported
    const deletedChats = new Set<string>();

    function startAnswer(chatId: string): AbortController {
      const controller = new AbortController();
      answers.set(chatId, controller);
      turns.set(chatId, (turns.get(chatId) ?? 0) + 1);
      set({
        answeringChatIds: [...answers.keys()],
        answerErrors: without(get().answerErrors, chatId),
        error: null,
      });
      return controller;
    }

    function endAnswer(chatId: string) {
      answers.delete(chatId);
      set({ answeringChatIds: [...answers.keys()] });
    }

    const approvalAnswers = new Map<string, (approved: boolean) => void>();
    let nextApproval = 1;

    function setApprovals(approvals: ToolApproval[]) {
      set({ approvals, pendingApproval: approvals[0] ?? null });
    }

    function askApproval(approval: Omit<ToolApproval, "id">): Promise<boolean> {
      const id = `approval-${nextApproval++}`;
      return new Promise((resolve) => {
        approvalAnswers.set(id, resolve);
        setApprovals([...get().approvals, { id, ...approval }]);
      });
    }

    function settleApproval(id: string | undefined, approved: boolean) {
      const resolve = id === undefined ? undefined : approvalAnswers.get(id);
      if (id === undefined || !resolve) return;
      approvalAnswers.delete(id);
      setApprovals(get().approvals.filter((item) => item.id !== id));
      resolve(approved);
    }

    /** Ends the waiting calls of one chat without running them. */
    function denyApprovalsOf(chatId: string) {
      for (const item of get().approvals.filter((waiting) => waiting.chatId === chatId)) {
        settleApproval(item.id, false);
      }
    }

    function setAttachmentErrors(chatId: string, errors: string[]) {
      const others = without(get().attachmentErrorsByChat, chatId);
      set({
        attachmentErrorsByChat: errors.length > 0 ? { ...others, [chatId]: errors } : others,
      });
    }

    function setMessages(chatId: string, messages: ChatMessage[]) {
      set({ messagesByChat: { ...get().messagesByChat, [chatId]: messages } });
    }

    function setHasOlder(chatId: string, hasOlder: boolean) {
      set({ hasOlderByChat: { ...get().hasOlderByChat, [chatId]: hasOlder } });
    }

    function replaceDraft(chatId: string, replacement: ChatMessage | null) {
      const others = (get().messagesByChat[chatId] ?? []).filter((message) => !message.streaming);
      setMessages(chatId, replacement ? [...others, replacement] : others);
    }

    type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };
    const settle = <T>(promise: Promise<T>): Promise<Settled<T>> =>
      promise.then(
        (value) => ({ ok: true, value }),
        (error: unknown) => ({ ok: false, error }),
      );

    async function loadConnections(): Promise<Connections> {
      // each source on its own: a failing keychain read for one provider must not hide the others
      const [openaiAccount, openaiKey, googleAccount, geminiKey, claudeKey] = await Promise.all([
        settle(api.oauthStatus()),
        settle(api.hasApiKey("openai")),
        settle(api.googleStatus()),
        settle(api.hasApiKey("google")),
        settle(api.hasApiKey("anthropic")),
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
        if (!(await api.setAutoTitle(chatId, title))) return;
        // only this chat is replaced: a whole list read here could undo what another chat just did
        const named = (await api.listChats()).find((item) => item.id === chatId);
        if (named) set({ chats: get().chats.map((item) => (item.id === chatId ? named : item)) });
      } catch {
        // a missing title is not worth an error; the next answer tries again
      }
    }

    /** One request to the chat's model without tools; the reply unmasked. An empty reply fails. */
    async function summarize(
      chatId: string,
      entries: Pick<ChatMessage, "role" | "text">[],
      vault: MaskVault,
      local: boolean,
      signal: AbortSignal,
      onUsage?: (usage: TokenUse) => void,
      onText?: (reply: string) => void,
    ): Promise<string> {
      // the instruction goes through the masking too: the user's own words may be in it
      const messages = await buildOutbound({
        history: entries,
        vault,
        maskingEnabled: get().maskingEnabled && !local,
        rules: lifecycle?.maskingRules?.(),
      });
      const unmasker = new StreamUnmasker(vault);
      let reply = "";
      await streamer.stream(
        { chatId, history: [], outbound: { messages, withoutTools: true } },
        signal,
        (delta) => {
          reply += unmasker.push(delta);
          onText?.(reply);
        },
        undefined,
        onUsage,
      );
      reply += unmasker.end();
      // a stopped request may still return what came so far: it is not a summary to save
      if (signal.aborted) throw new Error("the summary was stopped");
      if (reply.trim() === "") throw new Error("the model sent an empty summary");
      return reply.trim();
    }

    /**
     * The history the model gets (E26-C3): the chat's active summary segments and the messages
     * after the newest one, read from the core. When that is over the trigger budget (or `force`),
     * the older part of the delta becomes a new level-0 segment, and crowded levels are rolled up
     * (E26-C4, C5). The messages themselves are never changed. A failed summary leaves the request
     * as it was and shows an error (E26-C6).
     */
    async function historyToSend(
      chatId: string,
      vault: MaskVault,
      local: boolean,
      signal: AbortSignal,
      options: { force?: boolean; instructions?: string } = {},
    ) {
      const settings = lifecycle?.compaction?.() ?? DEFAULT_COMPACTION;
      let segments = await api.listSummaries(chatId);
      const delta: Pick<ChatMessage, "id" | "role" | "text">[] = await api.listMessagesAfter(
        chatId,
        segments[segments.length - 1]?.upto ?? 0,
      );
      const keepSegments = (items: SummarySegment[]) =>
        set({ summariesByChat: { ...get().summariesByChat, [chatId]: items } });
      keepSegments(segments);
      const current = withSegments(segments, delta);
      const model = get().chats.find((chat) => chat.id === chatId)?.model ?? "";
      const asOutbound = current.map((item) => ({ role: item.role, content: item.text }));
      const over = contextUse(asOutbound, model, 0, settings.ratio).needsCompaction;
      if (!options.force && !(settings.auto && over)) return current;

      const budget = triggerBudget(contextLimit(model), settings.ratio);
      const cap = segmentCap(budget);
      // asked for: everything but the newest exchange is summarized
      const part = splitDelta(delta, options.force ? 0 : budget * KEEP_SHARE);
      if (!part) {
        if (options.force) {
          set({
            answerErrors: {
              ...get().answerErrors,
              [chatId]: "There are too few messages to summarize yet.",
            },
          });
        }
        return current;
      }
      const ask = (instruction: string) => ({
        role: "user" as const,
        text: withCap(instruction, cap, options.instructions),
      });
      // the use of every summary request of this compaction, summed (E27-C4)
      let used: TokenUse | null = null;
      const onUsage = (usage: TokenUse) => {
        used = addUse(used, usage);
      };
      let added = false;
      // the compaction has its own stop: it ends with the answer, or alone from its line (E27-C9)
      const own = new AbortController();
      const follow = () => own.abort();
      signal.addEventListener("abort", follow);
      compacting.set(chatId, own);
      const showProgress = (state: CompactingState | null) =>
        set({
          compactingByChat: state
            ? { ...get().compactingByChat, [chatId]: state }
            : without(get().compactingByChat, chatId),
        });
      // the share of the cap the summary has reached, an estimate (the model may stop earlier)
      const progress = (phase: CompactingState["phase"]) => (reply: string) => {
        const percent = Math.min(99, Math.floor((estimateTokens(reply) / cap) * 100));
        const shown = get().compactingByChat[chatId];
        if (shown?.phase !== phase || shown.percent !== percent) showProgress({ phase, percent });
      };
      showProgress({ phase: "summary", percent: 0 });
      try {
        // only the delta is summarized; the last segment carries the names and threads over
        const last = segments[segments.length - 1];
        const context = last ? [{ role: "user" as const, text: CONTEXT_LABEL + last.text }] : [];
        const text = await summarize(
          chatId,
          [...context, ...part.older, ask(SUMMARY_INSTRUCTION)],
          vault,
          local,
          own.signal,
          onUsage,
          progress("summary"),
        );
        await api.addSummary(chatId, part.fromId, part.upto, text);
        added = true;
        segments = await api.listSummaries(chatId);
        // a crowded level merges its oldest segments one level up, from their texts only
        for (let round = 0; round < 16; round++) {
          const merge = rollUpPlan(segments, budget);
          if (merge.length < 2) break;
          showProgress({ phase: "merge", percent: 0 });
          const joined = merge.map((item) => `${segmentHeading(item)}\n${item.text}`).join("\n\n");
          const merged = await summarize(
            chatId,
            [{ role: "user", text: joined }, ask(MERGE_INSTRUCTION)],
            vault,
            local,
            own.signal,
            onUsage,
            progress("merge"),
          );
          await api.mergeSummaries(
            chatId,
            merge.map((item) => item.id),
            merged,
          );
          segments = await api.listSummaries(chatId);
        }
      } catch (error) {
        if (!own.signal.aborted) {
          set({
            answerErrors: {
              ...get().answerErrors,
              [chatId]: `The older messages could not be summarized, so the whole chat was sent: ${messageOf(error)}`,
            },
          });
        }
        // what was saved before the failure still counts
        segments = await api.listSummaries(chatId).catch(() => segments);
      } finally {
        signal.removeEventListener("abort", follow);
        compacting.delete(chatId);
        showProgress(null);
      }
      keepSegments(segments);
      const sent = withSegments(segments, delta);
      if (added) await recordCompaction(chatId, delta, current, sent, segments, part.upto, used);
      return sent;
    }

    /**
     * Keeps a record of a compaction (E27-C4): it follows the newest message, and holds the size
     * before and after, the summary that now covers the compacted messages and the summed use.
     */
    async function recordCompaction(
      chatId: string,
      delta: Pick<ChatMessage, "id">[],
      before: Pick<ChatMessage, "role" | "text">[],
      after: Pick<ChatMessage, "role" | "text">[],
      segments: SummarySegment[],
      upto: number,
      usage: TokenUse | null,
    ) {
      const tokensOf = (entries: Pick<ChatMessage, "role" | "text">[]) =>
        estimateRequestTokens(entries.map((item) => ({ role: item.role, content: item.text })));
      const covering = segments.find((item) => item.fromId <= upto && upto <= item.upto);
      try {
        await api.addCompaction(
          chatId,
          delta[delta.length - 1]?.id ?? upto,
          tokensOf(before),
          tokensOf(after),
          covering?.text ?? "",
          usage,
        );
        await Promise.all([refreshUsage(chatId), refreshCompactions(chatId)]);
      } catch {
        // the summary is saved and used; only its record is missing
      }
    }

    /** Reads the compactions from the first message of a chat's window on (E27-C10). */
    async function refreshCompactions(chatId: string) {
      const first = get().messagesByChat[chatId]?.find((message) => message.id > 0)?.id ?? 0;
      const items = await api.listCompactions(chatId, first);
      set({ compactionsByChat: { ...get().compactionsByChat, [chatId]: items } });
    }

    /** Reads a chat's token use again after a new report was saved. */
    async function refreshUsage(chatId: string) {
      const usage = await api.chatUsage(chatId);
      set({ usageByChat: { ...get().usageByChat, [chatId]: usage } });
    }

    // what the user chose for a file that was checked: send it as it is, or (the default) masked
    const fileMode = new Map<string, "raw" | "masked">();
    const fileFindings = new Map<string, ScanFinding[]>();
    // the running file checks by chat
    const reviews = new Map<
      string,
      { scan: AbortController; decide(decision: ReviewDecision): void }
    >();

    function settleReview(chatId: string, decision: ReviewDecision) {
      const review = reviews.get(chatId);
      if (!review) return;
      review.scan.abort();
      review.decide(decision);
      set({ reviewByChat: without(get().reviewByChat, chatId) });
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

    /** Sends the message and takes in the answer; a failure is thrown and becomes the chat's error. */
    async function answer(chatId: string, trimmed: string, controller: AbortController) {
      // sent before the chat was read: its last page is shown; the model's history is read apart
      if (!get().messagesByChat[chatId]) {
        const [page, files] = await Promise.all([
          api.listMessagesPage(chatId, null, PAGE_SIZE),
          api.listAttachments(chatId),
        ]);
        set({ attachmentsByChat: { ...get().attachmentsByChat, [chatId]: files } });
        setMessages(chatId, page.messages);
        setHasOlder(chatId, page.hasOlder);
      }

      // the waiting files are checked and read before anything is saved or sent
      const waiting = (get().attachmentsByChat[chatId] ?? []).filter(
        (item) => item.messageId === null,
      );
      const tooBig = requestFilesTooBig(get().attachmentsByChat[chatId] ?? []);
      if (tooBig) {
        setAttachmentErrors(chatId, [tooBig]);
        return;
      }
      try {
        await Promise.all(waiting.map(contentOf));
      } catch (error) {
        setAttachmentErrors(chatId, [messageOf(error)]);
        return;
      }

      let streamError: unknown = null;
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
              waiting.some((w) => w.id === item.id) ? { ...item, messageId: userMessage.id } : item,
            ),
          },
        });
        setAttachmentErrors(chatId, []);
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
      const aborted = new Promise<void>((resolve) => {
        if (controller.signal.aborted) resolve();
        controller.signal.addEventListener("abort", () => resolve());
      });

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
          const sendHistory = await historyToSend(chatId, vault, local, controller.signal);
          // only the files of what is sent are read; a summarized message's files went with it
          const filesByMessage = await filesOfHistory(chatId, sendHistory);
          const building = buildOutbound({
            history: sendHistory,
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
            const withFiles = appendFiles(messages, sendHistory, filesByMessage, (file) =>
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
        throw error;
      }
      if (vault) set({ vaultByChat: { ...get().vaultByChat, [chatId]: vault.entries() } });
      if (controller.signal.aborted) {
        replaceDraft(chatId, null); // stopped while the request was being prepared: nothing is sent
        return;
      }
      const unmasker = vault ? new StreamUnmasker(vault) : null;

      let received = "";
      // the use of every request of this answer (one per tool round), summed (E27-C3)
      let used: TokenUse | null = null;
      const onUsage = (usage: TokenUse) => {
        if (!deletedChats.has(chatId)) used = addUse(used, usage);
      };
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
          onUsage,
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
              // a stopped answer asks for nothing more
              approve: async (call) =>
                !controller.signal.aborted &&
                askApproval({
                  chatId,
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
      denyApprovalsOf(chatId); // Stop (or a failure) while a call waits for the user ends the wait

      // a placeholder that never completed is shown as it came
      if (unmasker) received += unmasker.end();

      // Keep and save whatever arrived, also after Stop or a failure.
      if (received === "" || deletedChats.has(chatId)) replaceDraft(chatId, null);
      else {
        const saved = await api.addMessage(chatId, "assistant", received);
        replaceDraft(chatId, saved);
        if (used) {
          const usage: TokenUse = used;
          await api
            .setMessageUsage(chatId, saved.id, usage)
            .then(() => refreshUsage(chatId))
            .catch(() => undefined); // the answer is saved; only its use is missing
        }
      }
      // the first answer names the chat, as long as the title is still the starting one
      if (!streamError && !controller.signal.aborted && received !== "") {
        void makeTitle(chatId, trimmed, received);
      }
      if (streamError) throw streamError;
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
      settingsTab: "providers",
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
      hasOlderByChat: {},
      attachmentsByChat: {},
      attachmentErrorsByChat: {},
      answeringChatIds: [],
      answerErrors: {},
      summariesByChat: {},
      usageByChat: {},
      compactNotes: {},
      compactingByChat: {},
      compactionsByChat: {},
      approvals: [],
      pendingApproval: null,
      reviewByChat: {},
      draftTexts: {},

      setDraftText: (chatId, text) =>
        set({
          draftTexts:
            text === ""
              ? without(get().draftTexts, chatId)
              : { ...get().draftTexts, [chatId]: text },
        }),

      answerApproval: (approved, id = get().approvals[0]?.id) => settleApproval(id, approved),

      clearAnswerError: (chatId) => set({ answerErrors: without(get().answerErrors, chatId) }),

      load: () => {
        loading ??= run(async () => {
          const [projects, folders, tags, chatTags, chats, modelResult, connections] =
            await Promise.all([
              api.listProjects(),
              api.listFolders(),
              api.listTags(),
              api.listChatTags(),
              api.listChats(),
              settle(api.listModels(ALL_PROVIDERS)),
              loadConnections(),
            ]);
          const models = modelResult.ok ? modelResult.value : [];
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
          const [models, connections] = await Promise.all([
            api.listModels(ALL_PROVIDERS),
            loadConnections(),
          ]);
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
          deletedChats.add(id);
          answers.get(id)?.abort();
          settleReview(id, "cancel");
          try {
            await api.deleteChat(id);
          } catch (error) {
            deletedChats.delete(id);
            throw error;
          }
          set({
            answerErrors: without(get().answerErrors, id),
            attachmentErrorsByChat: without(get().attachmentErrorsByChat, id),
            draftTexts: without(get().draftTexts, id),
          });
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
            errors.push(messageOf(error));
          }
        }
        setAttachmentErrors(chatId, errors);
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

      clearAttachmentErrors: (chatId) => setAttachmentErrors(chatId, []),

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

      answerReview: (decision, chatId = get().activeChatId) => {
        if (chatId) settleReview(chatId, decision);
      },

      reviewFiles: async (chatId = get().activeChatId) => {
        // a check or an answer of this chat is running: a second Enter starts nothing
        if (chatId && (reviews.has(chatId) || answers.has(chatId))) return "cancel";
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
          setAttachmentErrors(chat.id, [tooBig]);
          return "cancel";
        }
        const controller = new AbortController();
        const show = (review: SensitiveReview) =>
          set({ reviewByChat: { ...get().reviewByChat, [chat.id]: review } });
        const files: ReviewFile[] = [];
        let imagesChecked = 0;
        try {
          const decision = new Promise<ReviewDecision>((resolve) => {
            reviews.set(chat.id, { scan: controller, decide: resolve });
          });
          show({ phase: "scanning", progress: null, files: [], canMask: false });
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
                onProgress: (done, total) => {
                  if (controller.signal.aborted) return;
                  show({
                    phase: "scanning",
                    progress: { done, total },
                    files: [],
                    canMask: false,
                  });
                },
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
          show({
            phase: "decide",
            progress: null,
            files,
            // an image cannot be masked, and without the local model the choice is only Cancel / Send
            canMask: lifecycle?.localModel?.() != null && files.every((item) => item.note === null),
          });
          const chosen = await decision;
          for (const file of waiting) fileMode.set(file.id, chosen === "send" ? "raw" : "masked");
          return chosen;
        } catch (error) {
          setAttachmentErrors(chat.id, [messageOf(error)]);
          return "cancel";
        } finally {
          reviews.delete(chat.id);
          set({ reviewByChat: without(get().reviewByChat, chat.id) });
        }
      },

      sendWithReview: async (text) => {
        // the chat of the click: the user may open another one while the files are checked
        const chatId = get().activeChatId;
        if ((await get().reviewFiles(chatId)) === "cancel") return false;
        await get().sendMessage(text, chatId);
        return true;
      },

      loadMessages: (chatId) =>
        run(async () => {
          if (answers.has(chatId)) return;
          const turn = turns.get(chatId);
          const [page, files] = await Promise.all([
            api.listMessagesPage(chatId, null, PAGE_SIZE),
            api.listAttachments(chatId),
          ]);
          // a message was sent while this was read: what is shown is newer
          if (turns.get(chatId) !== turn) return;
          set({ attachmentsByChat: { ...get().attachmentsByChat, [chatId]: files } });
          setMessages(chatId, page.messages);
          setHasOlder(chatId, page.hasOlder);
          const segments = await api.listSummaries(chatId);
          set({ summariesByChat: { ...get().summariesByChat, [chatId]: segments } });
          await Promise.all([refreshUsage(chatId), refreshCompactions(chatId)]);
        }),

      loadOlder: async (chatId) => {
        const window = get().messagesByChat[chatId];
        const first = window?.find((message) => message.id > 0);
        if (!first || !get().hasOlderByChat[chatId] || readingOlder.has(chatId)) return;
        readingOlder.add(chatId);
        try {
          const page = await api.listMessagesPage(chatId, first.id, PAGE_SIZE);
          // the window may have changed meanwhile (an answer, a trim): the page goes before it
          const current = get().messagesByChat[chatId] ?? [];
          const start = current.find((message) => message.id > 0)?.id ?? Number.POSITIVE_INFINITY;
          const older = page.messages.filter((message) => message.id < start);
          setMessages(chatId, [...older, ...current]);
          setHasOlder(chatId, page.hasOlder);
          await refreshCompactions(chatId);
        } catch (error) {
          set({ error: messageOf(error) });
        } finally {
          readingOlder.delete(chatId);
        }
      },

      trimMessages: (chatId) => {
        const window = get().messagesByChat[chatId];
        if (!window || window.length <= MAX_WINDOW) return;
        setMessages(chatId, window.slice(-PAGE_SIZE));
        setHasOlder(chatId, true);
      },

      compactNow: (chatId, instructions) =>
        run(async () => {
          if (answers.has(chatId)) {
            set({
              compactNotes: {
                ...get().compactNotes,
                [chatId]: "Wait until the answer is done, then compact.",
              },
            });
            return;
          }
          if (compacting.has(chatId)) return;
          const vault = lifecycle ? await lifecycle.registry.vaultFor(chatId) : null;
          if (!vault) return;
          const model = get().chats.find((chat) => chat.id === chatId)?.model ?? "";
          set({
            answerErrors: without(get().answerErrors, chatId),
            compactNotes: without(get().compactNotes, chatId),
          });
          // the "Compacting…" line shows the progress, and the card the result (E27-C9, C10)
          await historyToSend(chatId, vault, isLocalModel(model), new AbortController().signal, {
            force: true,
            ...(instructions?.trim() ? { instructions } : {}),
          });
        }),

      stopCompacting: (chatId) => {
        compacting.get(chatId)?.abort();
      },

      sendMessage: async (text, chatId = get().activeChatId) => {
        const trimmed = text.trim();
        if (!chatId || trimmed === "" || answers.has(chatId)) return;
        // nothing is sent while no model is available
        if (get().chats.find((item) => item.id === chatId)?.model === NO_MODEL) return;

        // from here on the chat counts as being answered, so a second Enter sends nothing
        const controller = startAnswer(chatId);
        set({ compactNotes: without(get().compactNotes, chatId) }); // the note was about before
        try {
          await answer(chatId, trimmed, controller);
        } catch (error) {
          if (!deletedChats.has(chatId)) {
            set({ answerErrors: { ...get().answerErrors, [chatId]: messageOf(error) } });
          }
        } finally {
          endAnswer(chatId);
        }
      },

      stopStreaming: (chatId = get().activeChatId) => {
        if (chatId) answers.get(chatId)?.abort();
      },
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
