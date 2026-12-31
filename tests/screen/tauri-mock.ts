import type { Page } from "@playwright/test";

export interface MockChat {
  id: string;
  projectId: string | null;
  folderId: string | null;
  title: string;
  titleSource: "default" | "auto" | "user";
  model: string;
  pinned: boolean;
}

export interface MockMessage {
  id: number;
  chatId: string;
  role: "user" | "assistant";
  text: string;
}

export interface MockFolder {
  id: string;
  name: string;
  parentId: string | null;
  projectId: string | null;
}

export const folder = (
  id: string,
  name: string,
  parentId: string | null = null,
  projectId: string | null = null,
): MockFolder => ({ id, name, parentId, projectId });

export interface MockTag {
  id: string;
  name: string;
  color: string;
}

export const tag = (id: string, name: string, color = "#3b82f6"): MockTag => ({
  id,
  name,
  color,
});

export interface MockOptions {
  tags?: MockTag[];
  chatTags?: { chatId: string; tagId: string }[];
  projectNames?: string[];
  folders?: MockFolder[];
  chats?: MockChat[];
  messages?: MockMessage[];
  /** Text deltas the mocked provider streams, one every `streamDelayMs`. */
  streamChunks?: string[];
  streamDelayMs?: number;
  /** The answers of this chat fail with the reason after a while. */
  failFor?: { chatId: string; reason: string; afterMs: number };
  /** How long the model takes before it asks for `toolCall`. */
  toolDelayMs?: number;
  /** The local Ollama server: running with these models, or missing. */
  /** The first answer asks for this tool; later answers (after a tool message) are text. */
  toolCall?: { name: string; arguments: string };
  /** What "Test" says for an SSH host (status and message) and which tools an MCP server lists. */
  hostTest?: { status: string; message: string };
  mcpTools?: string[] | { error: string };
  /** The last connection error of each MCP server, by name. */
  mcpErrors?: Record<string, string>;
  /** The first try to save an SSH password fails, as with a locked keychain. */
  secretFailsOnce?: boolean;
  /** The ChatGPT account is signed in with this email from the start. */
  chatgptEmail?: string;
  /** Providers that already have a saved API key (openai, google, anthropic). */
  savedKeys?: string[];
  /** Saving an API key fails with this reason. */
  failKeySave?: string;
  ollama?: { running: boolean; models: string[]; answer?: string };
  /** The models the core offers; the default is one OpenAI model. */
  models?: { id: string; name: string }[];
  /** No model is offered (nothing is connected). */
  noModels?: boolean;
  /**
   * The vault at the start: "none" (first start), "locked" (needs `password`) or "unlocked" (the
   * default, so the other screen tests do not meet the vault). `window.__lockVault()` closes it.
   */
  vault?: { state: "none" | "locked" | "unlocked"; password?: string; recoveryKey?: string };
  /** What the model answers when it is asked for a chat title (none when not given). */
  titleReply?: string;
  /** The token use the provider reports at the end of each answer (none when not given). */
  streamUsage?: { input: number; output: number };
  /** A summary streamed in these parts, one every `summaryDelayMs`, instead of `titleReply`. */
  summaryChunks?: string[];
  summaryDelayMs?: number;
  /** How long a page read takes, as the real core over IPC (none when not given). */
  pageDelayMs?: number;
}

export const chat = (id: string, title: string): MockChat => ({
  id,
  projectId: null,
  folderId: null,
  title,
  titleSource: title === "New chat" ? "default" : "user",
  model: "gpt-5",
  pinned: false,
});

export const message = (
  id: number,
  chatId: string,
  role: "user" | "assistant",
  text: string,
): MockMessage => ({ id, chatId, role, text });

/** Replaces the Tauri bridge before the app loads, so the real UI runs without the Rust core. */
export async function installTauriMock(page: Page, options: MockOptions = {}) {
  await page.addInitScript((initial: MockOptions) => {
    let chats = [...(initial.chats ?? [])];
    let summaries: {
      id: number;
      chatId: string;
      level: number;
      fromId: number;
      upto: number;
      text: string;
      mergedInto: number | null;
    }[] = [];
    let nextSummary = 1;
    const activeSummaries = (chatId: string) =>
      summaries
        .filter((item) => item.chatId === chatId && item.mergedInto === null)
        .sort((a, b) => a.upto - b.upto)
        .map(({ id, level, fromId, upto, text }) => ({ id, level, fromId, upto, text }));
    let folders = [...(initial.folders ?? [])];
    let projects = (initial.projectNames ?? []).map((name, index) => ({
      id: `p${index}`,
      name,
      instructions: "",
      defaultModel: "",
    }));
    let nextFolder = 1;
    let tags = [...(initial.tags ?? [])];
    let chatTags = [...(initial.chatTags ?? [])];
    let nextTag = 1;
    const keys = new Set<string>(initial.savedKeys ?? []);
    const vaultSetup = initial.vault ?? { state: "unlocked" };
    let vaultState: "none" | "locked" | "unlocked" = vaultSetup.state;
    let vaultPassword = vaultSetup.password ?? "right-password";
    const vaultRecovery = vaultSetup.recoveryKey ?? "AAAA1111-BBBB2222-CCCC3333-DDDD4444";
    (window as unknown as Record<string, unknown>).__lockVault = () => {
      vaultState = "locked";
    };
    const listeners = new Map<string, number[]>();
    // closes the vault the way the core does when the screen locks, and tells the window
    (window as unknown as Record<string, unknown>).__emitVaultLocked = () => {
      vaultState = "locked";
      for (const id of listeners.get("vault-locked") ?? []) {
        callbacks.get(id)?.({ event: "vault-locked", id, payload: null });
      }
    };
    (window as unknown as Record<string, unknown>).__notifyVault = () => {
      for (const id of listeners.get("vault-locked") ?? []) {
        callbacks.get(id)?.({ event: "vault-locked", id, payload: null });
      }
    };
    // `window.__failCommand(name, message)` makes one command fail from now on
    const failures = new Map<string, string>();
    (window as unknown as Record<string, unknown>).__failCommand = (name: string, text: string) => {
      failures.set(name, text);
    };
    const needVault = () => {
      if (vaultState !== "unlocked") {
        // the core tells the window when a secret is asked for while the vault is closed
        (window as unknown as { __notifyVault: () => void }).__notifyVault();
        throw "vault is locked";
      }
    };
    let chatgptEmail: string | null = initial.chatgptEmail ?? null;
    (window as never as { __oauthSignIns: number }).__oauthSignIns = 0;
    const ollama = initial.ollama ?? { running: false, models: [] };
    const vault: [string, string, string][] = []; // chatId, token, value
    const snapshots = new Map<number, string>();
    const sentRequests: unknown[] = [];
    const toolRuns: unknown[] = [];
    let webSettings = { enabled: false, searxng: "" };
    const attachments: {
      id: string;
      chatId: string;
      name: string;
      kind: string;
      size: number;
      messageId: number | null;
      text: string;
    }[] = [];
    const titleRequests: unknown[] = [];
    const exportsWritten: unknown[] = [];
    (window as unknown as Record<string, unknown>).__exports = exportsWritten;
    (window as unknown as Record<string, unknown>).__titleRequests = titleRequests;
    (window as unknown as Record<string, unknown>).__toolRuns = toolRuns;
    (window as unknown as Record<string, unknown>).__sentRequests = sentRequests;
    // the reads of a chat's messages: a page (E26-C11) or the whole chat
    const pageReads: { chatId: string; beforeId: number | null; limit: number }[] = [];
    let fullReads = 0;
    (window as unknown as Record<string, unknown>).__pageReads = pageReads;
    (window as unknown as Record<string, unknown>).__fullReads = () => fullReads;
    const messages = [...(initial.messages ?? [])];
    let nextId = 1;
    let nextMessageId = 1000;
    // the provider's token use of the answers and the compaction records (E27)
    type Use = { input: number; output: number };
    const messageUsage = new Map<number, Use>();
    let compactions: {
      id: number;
      chatId: string;
      afterId: number;
      beforeTokens: number;
      afterTokens: number;
      text: string;
      usage: Use | null;
    }[] = [];
    const callbacks = new Map<number, (raw: unknown) => void>();
    let nextCallback = 1;

    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    // the streams a stop cancelled; a cancelled summary sends nothing more
    const cancelled = new Set<string>();

    async function streamReply(args: {
      chatId: string;
      streamId: string;
      outbound?: { messages: unknown[]; turnMessageId?: number; withoutTools?: boolean };
      onEvent: { id: number };
    }) {
      if (args.outbound?.withoutTools) {
        // the request for a title: answered with the scripted title, not counted as a message sent
        const send = callbacks.get(args.onEvent.id);
        titleRequests.push(args.outbound.messages);
        if (initial.summaryChunks) {
          let part = 0;
          for (const text of initial.summaryChunks) {
            await wait(initial.summaryDelayMs ?? 20);
            if (cancelled.has(args.streamId)) break;
            send?.({ index: part++, message: { type: "text_delta", text } });
          }
          send?.({ index: part, message: { type: "done" } });
          return;
        }
        if (initial.titleReply) {
          send?.({ index: 0, message: { type: "text_delta", text: initial.titleReply } });
        }
        send?.({ index: 1, message: { type: "done" } });
        return;
      }
      if (args.outbound) {
        sentRequests.push(args.outbound.messages);
        if (args.outbound.turnMessageId !== undefined) {
          snapshots.set(
            args.outbound.turnMessageId,
            JSON.stringify({ messages: args.outbound.messages }),
          );
        }
      }
      const send = callbacks.get(args.onEvent.id);
      let index = 0;
      const answered = (args.outbound?.messages as { role: string }[] | undefined)?.some(
        (item) => item.role === "tool",
      );
      if (initial.failFor?.chatId === args.chatId) {
        await wait(initial.failFor.afterMs);
        throw initial.failFor.reason;
      }
      if (initial.toolCall && !answered) {
        await wait(initial.toolDelayMs ?? 0);
        send?.({
          index: index++,
          message: { type: "tool_call", id: "call_1", ...initial.toolCall },
        });
        send?.({ index: index++, message: { type: "done" } });
        return;
      }
      for (const text of initial.streamChunks ?? []) {
        await wait(initial.streamDelayMs ?? 20);
        send?.({ index: index++, message: { type: "text_delta", text } });
      }
      if (initial.streamUsage) {
        send?.({
          index: index++,
          message: {
            type: "usage",
            input_tokens: initial.streamUsage.input,
            output_tokens: initial.streamUsage.output,
          },
        });
      }
      send?.({ index: index++, message: { type: "done" } });
    }

    const internals = {
      transformCallback(callback: (raw: unknown) => void) {
        const id = nextCallback++;
        callbacks.set(id, callback);
        return id;
      },
      unregisterCallback(id: number) {
        callbacks.delete(id);
      },
      async invoke(
        command: string,
        args: Record<string, unknown>,
        options?: { headers?: Record<string, string> },
      ) {
        const failure = failures.get(command);
        if (failure !== undefined) throw failure;
        switch (command) {
          case "add_attachment": {
            const bytes = args as unknown as ArrayBuffer;
            const name = new TextDecoder().decode(
              Uint8Array.from(atob(options?.headers?.["file-name"] ?? ""), (c) => c.charCodeAt(0)),
            );
            if (bytes.byteLength > 20 * 1024 * 1024) {
              throw `${name} is too big: the limit is 20 MB`;
            }
            if (name.endsWith(".bin")) throw `${name}: this kind of file is not supported`;
            const added = {
              id: `a${attachments.length + 1}`,
              chatId: options?.headers?.["chat-id"] ?? "",
              name,
              kind: "text",
              size: bytes.byteLength,
              messageId: null as number | null,
              text: new TextDecoder().decode(bytes),
            };
            attachments.push(added);
            return added;
          }
          case "list_attachments":
            return attachments.filter((item) => item.chatId === args.chatId);
          case "read_attachment_text":
            return {
              text: attachments.find((item) => item.id === args.id)?.text ?? "",
              cut: false,
              note: null,
            };
          case "link_attachments": {
            for (const item of attachments) {
              if ((args.ids as string[]).includes(item.id)) item.messageId = Number(args.messageId);
            }
            return null;
          }
          case "remove_attachment": {
            const at = attachments.findIndex((item) => item.id === args.id);
            if (at >= 0) attachments.splice(at, 1);
            return null;
          }
          case "list_projects":
            return projects;
          case "delete_chat":
            chats = chats.filter((item) => item.id !== args.id);
            compactions = compactions.filter((item) => item.chatId !== args.id);
            chatTags = chatTags.filter((item) => item.chatId !== args.id);
            return null;
          case "delete_project": {
            // the same rule as the database (ADR 0007)
            const used =
              folders.some((item) => item.projectId === args.id) ||
              chats.some((item) => item.projectId === args.id);
            if (used) throw "The project still has folders or chats in it. Move them first.";
            projects = projects.filter((item) => item.id !== args.id);
            return null;
          }
          case "list_chats":
            return chats;
          case "search_chat_ids": {
            const needle = String(args.query).toLowerCase();
            const has = (text: string) => text.toLowerCase().includes(needle);
            return chats
              .filter(
                (item) =>
                  has(item.title) ||
                  has(folders.find((f) => f.id === item.folderId)?.name ?? "") ||
                  messages.some((m) => m.chatId === item.id && has(m.text)) ||
                  chatTags.some(
                    (link) =>
                      link.chatId === item.id &&
                      has(tags.find((t) => t.id === link.tagId)?.name ?? ""),
                  ),
              )
              .map((item) => item.id);
          }
          case "list_tags":
            return tags;
          case "create_tag": {
            const name = String(args.name).trim();
            if (tags.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
              throw `There is already a tag named "${name}".`;
            }
            const created = { id: `nt-${nextTag++}`, name, color: String(args.color) };
            tags = [...tags, created];
            return created;
          }
          case "update_tag":
            tags = tags.map((item) =>
              item.id === args.id
                ? { ...item, name: String(args.name).trim(), color: String(args.color) }
                : item,
            );
            return null;
          case "delete_tag":
            tags = tags.filter((item) => item.id !== args.id);
            chatTags = chatTags.filter((link) => link.tagId !== args.id);
            return null;
          case "list_chat_tags":
            return chatTags;
          case "add_chat_tag":
            if (!chatTags.some((l) => l.chatId === args.chatId && l.tagId === args.tagId)) {
              chatTags = [...chatTags, { chatId: String(args.chatId), tagId: String(args.tagId) }];
            }
            return null;
          case "remove_chat_tag":
            chatTags = chatTags.filter(
              (l) => !(l.chatId === args.chatId && l.tagId === args.tagId),
            );
            return null;
          case "list_folders":
            return folders;
          case "create_folder": {
            const parent = folders.find((item) => item.id === args.parentId);
            const created = {
              id: `nf-${nextFolder++}`,
              name: String(args.name).trim(),
              parentId: (args.parentId as string | null) ?? null,
              projectId: parent ? parent.projectId : ((args.projectId as string | null) ?? null),
            };
            folders = [...folders, created];
            return created;
          }
          case "rename_folder":
            folders = folders.map((item) =>
              item.id === args.id ? { ...item, name: String(args.name).trim() } : item,
            );
            return null;
          case "move_folder": {
            const parent = folders.find((item) => item.id === args.parentId);
            const projectId = parent
              ? parent.projectId
              : ((args.projectId as string | null) ?? null);
            const inside = new Set([args.id as string]);
            for (let again = true; again; ) {
              again = false;
              for (const item of folders) {
                if (item.parentId && inside.has(item.parentId) && !inside.has(item.id)) {
                  inside.add(item.id);
                  again = true;
                }
              }
            }
            folders = folders.map((item) =>
              item.id === args.id
                ? { ...item, parentId: (args.parentId as string | null) ?? null, projectId }
                : inside.has(item.id)
                  ? { ...item, projectId }
                  : item,
            );
            chats = chats.map((item) =>
              item.folderId && inside.has(item.folderId) ? { ...item, projectId } : item,
            );
            return null;
          }
          case "delete_folder":
            folders = folders.filter((item) => item.id !== args.id);
            return null;
          case "set_chat_folder": {
            const target = folders.find((item) => item.id === args.folderId);
            chats = chats.map((item) =>
              item.id === args.id
                ? {
                    ...item,
                    folderId: target ? target.id : null,
                    projectId: target ? target.projectId : item.projectId,
                  }
                : item,
            );
            return null;
          }
          case "create_chat": {
            const created = {
              id: `new-${nextId++}`,
              projectId: folders.find((f) => f.id === args.folderId)
                ? (folders.find((f) => f.id === args.folderId)?.projectId ?? null)
                : ((args.projectId as string | null) ?? null),
              folderId: folders.find((f) => f.id === args.folderId) ? String(args.folderId) : null,
              title: String(args.title),
              titleSource: (String(args.title) === "New chat" ? "default" : "user") as
                | "default"
                | "user",
              model: String(args.model),
              pinned: false,
            };
            chats = [created, ...chats];
            return created;
          }
          case "list_messages":
            fullReads++;
            return messages.filter((item) => item.chatId === args.chatId);
          case "add_message": {
            const added = {
              id: nextMessageId++,
              chatId: args.chatId as string,
              role: args.role as "user" | "assistant",
              text: String(args.text),
            };
            messages.push(added);
            return added;
          }
          case "move_chat":
            chats = chats.map((item) =>
              item.id === args.id
                ? { ...item, projectId: (args.projectId as string | null) ?? null, folderId: null }
                : item,
            );
            return null;
          case "outbound_snapshot":
            return snapshots.get(args.messageId as number) ?? null;
          case "vault_entries":
            return vault.filter((row) => row[0] === args.chatId).map((row) => [row[1], row[2]]);
          case "save_vault_entry":
            vault.push([String(args.chatId), String(args.token), String(args.value)]);
            return null;
          case "set_chat_model":
            chats = chats.map((item) =>
              item.id === args.id ? { ...item, model: String(args.model) } : item,
            );
            return null;
          case "rename_chat":
            chats = chats.map((item) =>
              item.id === args.id
                ? { ...item, title: String(args.title), titleSource: "user" as const }
                : item,
            );
            return null;
          case "list_summaries":
            return activeSummaries(String(args.chatId));
          case "add_summary": {
            const made = {
              id: nextSummary++,
              chatId: String(args.chatId),
              level: 0,
              fromId: Number(args.fromId),
              upto: Number(args.upto),
              text: String(args.text),
              mergedInto: null,
            };
            summaries.push(made);
            return { ...made, chatId: undefined, mergedInto: undefined };
          }
          case "merge_summaries": {
            const ids = args.ids as number[];
            const parts = activeSummaries(String(args.chatId)).filter((item) =>
              ids.includes(item.id),
            );
            const first = parts[0];
            const last = parts[parts.length - 1];
            if (!first || !last) throw "nothing to merge";
            const made = {
              id: nextSummary++,
              chatId: String(args.chatId),
              level: first.level + 1,
              fromId: first.fromId,
              upto: last.upto,
              text: String(args.text),
              mergedInto: null,
            };
            summaries = summaries.map((item) =>
              ids.includes(item.id) ? { ...item, mergedInto: made.id } : item,
            );
            summaries.push(made);
            return { ...made, chatId: undefined, mergedInto: undefined };
          }
          case "list_messages_page": {
            pageReads.push({
              chatId: String(args.chatId),
              beforeId: args.beforeId === null ? null : Number(args.beforeId),
              limit: Number(args.limit),
            });
            if (initial.pageDelayMs) await wait(initial.pageDelayMs);
            const before = args.beforeId === null ? Infinity : Number(args.beforeId);
            const older = messages.filter(
              (item) => item.chatId === args.chatId && item.id < before,
            );
            const limit = Number(args.limit);
            return { messages: older.slice(-limit), hasOlder: older.length > limit };
          }
          case "set_message_usage": {
            const found = messages.find(
              (item) => item.id === Number(args.messageId) && item.chatId === args.chatId,
            );
            if (!found) throw "no such message in this chat";
            messageUsage.set(found.id, args.usage as Use);
            return null;
          }
          case "chat_usage": {
            const sum = (uses: Use[]) =>
              uses.reduce(
                (total, use) => ({
                  input: total.input + use.input,
                  output: total.output + use.output,
                }),
                { input: 0, output: 0 },
              );
            const answers = messages
              .filter((item) => item.chatId === args.chatId && messageUsage.has(item.id))
              .map((item) => messageUsage.get(item.id) as Use);
            const own = compactions.filter((item) => item.chatId === args.chatId);
            return {
              answers: sum(answers),
              compactions: sum(own.flatMap((item) => (item.usage ? [item.usage] : []))),
              last: answers[answers.length - 1] ?? null,
            };
          }
          case "add_compaction": {
            const made = {
              id: compactions.length + 1,
              chatId: String(args.chatId),
              afterId: Number(args.afterId),
              beforeTokens: Number(args.beforeTokens),
              afterTokens: Number(args.afterTokens),
              text: String(args.text),
              usage: (args.usage as Use | null) ?? null,
            };
            compactions.push(made);
            return { ...made, chatId: undefined };
          }
          case "list_compactions":
            return compactions
              .filter((item) => item.chatId === args.chatId && item.afterId >= Number(args.fromId))
              .sort((a, b) => a.afterId - b.afterId || a.id - b.id)
              .map((item) => ({ ...item, chatId: undefined }));
          case "list_messages_after":
            return messages.filter(
              (item) => item.chatId === args.chatId && item.id > Number(args.afterId),
            );
          case "set_auto_title": {
            const target = chats.find((item) => item.id === args.id);
            if (!target || target.titleSource !== "default" || !String(args.title).trim()) {
              return false;
            }
            chats = chats.map((item) =>
              item.id === args.id
                ? { ...item, title: String(args.title).trim(), titleSource: "auto" as const }
                : item,
            );
            return true;
          }
          case "set_pinned":
            chats = chats.map((item) =>
              item.id === args.id ? { ...item, pinned: Boolean(args.pinned) } : item,
            );
            return null;
          case "list_models":
            return initial.noModels ? [] : (initial.models ?? [{ id: "gpt-5", name: "GPT-5" }]);
          case "oauth_status":
            return { signedIn: chatgptEmail !== null, email: chatgptEmail };
          case "oauth_sign_in":
            (window as never as { __oauthSignIns: number }).__oauthSignIns += 1;
            chatgptEmail = "me@example.test";
            return { signedIn: true, email: chatgptEmail };
          case "oauth_sign_out":
            chatgptEmail = null;
            return true;
          case "oauth_cancel_sign_in":
            return null;
          case "google_status":
            return { clientConfigured: false, signedIn: false, email: null };
          case "ollama_status":
            return ollama.running
              ? {
                  available: true,
                  models: ollama.models,
                  cloudModels: ollama.models.filter((name) => /(:|-)cloud$/i.test(name)),
                  detail: null,
                }
              : { available: false, models: [], detail: "Ollama is not running at this address." };
          case "ollama_ask":
            return ollama.running
              ? { text: ollama.answer ?? "ok", error: null }
              : { text: null, error: "Ollama is not running at this address." };
          case "vault_status":
            return vaultState;
          case "vault_create":
            vaultPassword = String(args.password);
            vaultState = "unlocked";
            return vaultRecovery;
          case "vault_unlock":
            if (args.password !== vaultPassword) throw "wrong password or recovery key";
            vaultState = "unlocked";
            return null;
          case "vault_unlock_with_recovery":
            if (args.recoveryKey !== vaultRecovery) throw "wrong password or recovery key";
            vaultState = "unlocked";
            return null;
          case "vault_lock":
            (window as unknown as { __emitVaultLocked: () => void }).__emitVaultLocked();
            return null;
          case "vault_change_password":
            needVault();
            vaultPassword = String(args.password);
            return null;
          case "vault_new_recovery_key":
            needVault();
            return "EEEE5555-FFFF6666-1111AAAA-2222BBBB";
          case "vault_reset":
            vaultState = "none";
            keys.clear();
            (window as unknown as { __notifyVault: () => void }).__notifyVault();
            return null;
          case "has_api_key":
            return keys.has(String(args.provider));
          case "save_api_key":
            needVault();
            if (initial.failKeySave) throw initial.failKeySave;
            keys.add(String(args.provider));
            return null;
          case "delete_api_key":
            keys.delete(String(args.provider));
            return null;
          case "list_auth_methods":
            return args.provider === "anthropic" ? ["apiKey"] : ["oauth", "apiKey"];
          case "list_ssh_hosts":
            return JSON.parse(localStorage.getItem("mock.sshHosts") ?? "[]");
          case "ssh_groups":
            return JSON.parse(localStorage.getItem("mock.sshGroups") ?? "[]");
          case "add_ssh_group": {
            const groups: string[] = JSON.parse(localStorage.getItem("mock.sshGroups") ?? "[]");
            const name = String(args.name).trim();
            if (groups.includes(name)) throw `There is already a group named "${name}".`;
            groups.push(name);
            localStorage.setItem("mock.sshGroups", JSON.stringify(groups));
            return groups;
          }
          case "delete_ssh_group": {
            const hosts: { group: string }[] = JSON.parse(
              localStorage.getItem("mock.sshHosts") ?? "[]",
            );
            if (hosts.some((host) => host.group === args.name)) throw "The group still has hosts.";
            const groups = (
              JSON.parse(localStorage.getItem("mock.sshGroups") ?? "[]") as string[]
            ).filter((group) => group !== args.name);
            localStorage.setItem("mock.sshGroups", JSON.stringify(groups));
            return groups;
          }
          case "save_ssh_hosts": {
            let next = Number(localStorage.getItem("mock.sshNext") ?? "1");
            const list = (args.list as { id: number }[]).map((host) =>
              host.id === 0 ? { ...host, id: next++ } : host,
            );
            localStorage.setItem("mock.sshNext", String(next));
            localStorage.setItem("mock.sshHosts", JSON.stringify(list));
            // the secret of a deleted host goes with it
            const secrets = JSON.parse(localStorage.getItem("mock.sshSecrets") ?? "{}");
            for (const id of Object.keys(secrets)) {
              if (!list.some((host) => String(host.id) === id)) delete secrets[id];
            }
            localStorage.setItem("mock.sshSecrets", JSON.stringify(secrets));
            return list;
          }
          case "ssh_hosts_with_secret":
            return Object.keys(JSON.parse(localStorage.getItem("mock.sshSecrets") ?? "{}")).map(
              Number,
            );
          case "set_ssh_secret": {
            if (initial.secretFailsOnce) {
              initial.secretFailsOnce = false;
              throw "The keychain is locked.";
            }
            const secrets = JSON.parse(localStorage.getItem("mock.sshSecrets") ?? "{}");
            secrets[String(args.id)] = args.secret;
            localStorage.setItem("mock.sshSecrets", JSON.stringify(secrets));
            return null;
          }
          case "clear_ssh_secret": {
            const secrets = JSON.parse(localStorage.getItem("mock.sshSecrets") ?? "{}");
            delete secrets[String(args.id)];
            localStorage.setItem("mock.sshSecrets", JSON.stringify(secrets));
            return null;
          }
          case "test_ssh_host":
            return initial.hostTest ?? { status: "ok", message: "It works." };
          case "accept_ssh_host_key":
            initial.hostTest = { status: "ok", message: "It works." };
            return null;
          case "list_mcp_servers":
            return JSON.parse(localStorage.getItem("mock.mcpServers") ?? "[]");
          case "save_mcp_servers":
            localStorage.setItem("mock.mcpServers", JSON.stringify(args.list));
            return null;
          case "mcp_errors":
            return initial.mcpErrors ?? {};
          case "test_mcp_server": {
            const tools = initial.mcpTools ?? ["echo"];
            if (!Array.isArray(tools)) throw tools.error;
            return tools;
          }
          case "plugin:event|listen": {
            const handler = args.handler as number;
            listeners.set(args.event as string, [
              ...(listeners.get(args.event as string) ?? []),
              handler,
            ]);
            return handler;
          }
          case "plugin:event|unlisten":
            return null;
          case "plugin:dialog|save":
            return "/tmp/test-export.md";
          case "export_write":
            exportsWritten.push(args);
            return null;
          case "get_web_settings":
            return webSettings;
          case "save_web_settings": {
            // the same check as the Rust core
            const next = args.settings as { enabled: boolean; searxng: string };
            const address = next.searxng.trim();
            if (address !== "" && !/^https?:\/\//.test(address)) {
              throw "The SearXNG address must start with http:// or https://.";
            }
            webSettings = { enabled: next.enabled, searxng: address.replace(/\/+$/, "") };
            return null;
          }
          case "run_tool":
            toolRuns.push(args);
            return "ran";
          case "stream_reply":
            return streamReply(args as never);
          case "cancel_stream":
            cancelled.add(String(args.streamId));
            return null;
          default:
            return null;
        }
      },
    };
    // The real Tauri freezes `invoke`: code that tries to replace it throws, as in the app.
    Object.defineProperty(internals, "invoke", { writable: false, configurable: false });
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = internals;
  }, options);
}
