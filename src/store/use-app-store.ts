import { useStore } from "zustand";
import { tauriChatApi } from "../lib/tauri-chat-api";
import { tauriReplyStreamer } from "../lib/tauri-reply-streamer";
import { tauriVaultStorage } from "../lib/tauri-vault-storage";
import { VaultRegistry } from "../lifecycle/mask-vault";
import { type AppState, createAppStore } from "./app-store";

const MASKING_KEY = "maskingEnabled";

/** Masking is on unless the user switched it off. */
function savedMasking(): boolean {
  return typeof localStorage === "undefined" || localStorage.getItem(MASKING_KEY) !== "off";
}

export const appStore = createAppStore(tauriChatApi, tauriReplyStreamer, {
  registry: new VaultRegistry(tauriVaultStorage),
  maskingEnabled: savedMasking(),
  saveMaskingEnabled: (enabled) => localStorage.setItem(MASKING_KEY, enabled ? "on" : "off"),
});

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
