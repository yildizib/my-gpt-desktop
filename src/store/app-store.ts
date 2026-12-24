import { createStore } from "zustand/vanilla";
import type { Chat, ChatApi, Project } from "../lib/chat-types";

export const DEFAULT_MODEL = "GPT-5";
const NEW_CHAT_TITLE = "New chat";

export interface AppState {
  projects: Project[];
  chats: Chat[];
  activeChatId: string | null;
  expandedProjectIds: string[];
  searchQuery: string;
  /** Chats matching the current search, or null when no search is active. */
  matchingChatIds: string[] | null;
  error: string | null;
  load(): Promise<void>;
  newChat(): Promise<void>;
  openChat(id: string): void;
  toggleProject(id: string): void;
  togglePinned(id: string): Promise<void>;
  moveChat(id: string, projectId: string | null): Promise<void>;
  deleteChat(id: string): Promise<void>;
  setSearch(query: string): Promise<void>;
}

/** Builds the application store on top of a storage API, so tests can use an in-memory fake. */
export function createAppStore(api: ChatApi) {
  return createStore<AppState>()((set, get) => {
    async function run(action: () => Promise<void>) {
      try {
        await action();
        set({ error: null });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : String(error) });
      }
    }

    // Calls that arrive while a load is running share it, so a double start (React StrictMode in
    // development) cannot create two starting chats.
    let loading: Promise<void> | null = null;

    async function refreshChats() {
      set({ chats: await api.listChats() });
    }

    return {
      projects: [],
      chats: [],
      activeChatId: null,
      expandedProjectIds: [],
      searchQuery: "",
      matchingChatIds: null,
      error: null,

      load: () => {
        loading ??= run(async () => {
          const [projects, chats] = await Promise.all([api.listProjects(), api.listChats()]);
          set({
            projects,
            chats,
            activeChatId: chats[0]?.id ?? null,
            expandedProjectIds: projects.map((project) => project.id),
          });
          if (chats.length === 0) await get().newChat();
        }).finally(() => {
          loading = null;
        });
        return loading;
      },

      newChat: () =>
        run(async () => {
          const chat = await api.createChat(NEW_CHAT_TITLE, null, DEFAULT_MODEL);
          set({ chats: [chat, ...get().chats], activeChatId: chat.id });
        }),

      openChat: (id) => set({ activeChatId: id }),

      toggleProject: (id) => {
        const expanded = get().expandedProjectIds;
        set({
          expandedProjectIds: expanded.includes(id)
            ? expanded.filter((projectId) => projectId !== id)
            : [...expanded, id],
        });
      },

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
          }
        }),

      deleteChat: (id) =>
        run(async () => {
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
    };
  });
}

export type AppStore = ReturnType<typeof createAppStore>;
