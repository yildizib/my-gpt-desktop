import { useStore } from "zustand";
import { tauriChatApi } from "../lib/tauri-chat-api";
import { type AppState, createAppStore } from "./app-store";

export const appStore = createAppStore(tauriChatApi);

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
