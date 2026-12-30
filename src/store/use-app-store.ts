import { loadCompaction } from "../lifecycle/compaction-settings";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { useStore } from "zustand";
import { loadLocalModelSettings, type SettingsStorage } from "../lib/local-model-settings";
import { isCloudModelName } from "../lib/local-models";
import { tauriChatApi } from "../lib/tauri-chat-api";
import { tauriOllamaApi } from "../lib/tauri-ollama-api";
import { tauriReplyStreamer } from "../lib/tauri-reply-streamer";
import { tauriVaultStorage } from "../lib/tauri-vault-storage";
import type { LocalModelMasking } from "../lifecycle/local-masker";
import { VaultRegistry } from "../lifecycle/mask-vault";
import { loadRules } from "../lifecycle/masking-rules";
import { type AppState, createAppStore, type OpenStateStorage } from "./app-store";

/** The extension of a file name without the dot ("chat.md" gives "md"). */
function extensionOf(name: string): string {
  return name.slice(name.lastIndexOf(".") + 1);
}

const MASKING_KEY = "maskingEnabled";

/** Masking is on unless the user switched it off. */
function savedMasking(): boolean {
  return typeof localStorage === "undefined" || localStorage.getItem(MASKING_KEY) !== "off";
}

/** The local model for masking when it is switched on and a model is chosen; read at every send. */
export function savedLocalModel(storage?: SettingsStorage | null): LocalModelMasking | null {
  const settings = loadLocalModelSettings(storage);
  if (!settings.enabled || settings.model === "") return null;
  // a cloud model is not on this computer: it is ignored until the user allows it
  if (!settings.allowCloud && isCloudModelName(settings.model)) return null;
  return {
    skill: settings.skill,
    ask: async (prompt) => {
      try {
        const answer = await tauriOllamaApi.ask(
          settings.address,
          settings.allowRemote,
          settings.allowCloud,
          settings.model,
          prompt,
        );
        return answer.text;
      } catch {
        return null;
      }
    },
    // a model that cannot see images answers with an error, which is a missing answer
    askAboutImage: async (prompt, imageData) => {
      try {
        const answer = await tauriOllamaApi.ask(
          settings.address,
          settings.allowRemote,
          settings.allowCloud,
          settings.model,
          prompt,
          [imageData],
        );
        return answer.text;
      } catch {
        return null;
      }
    },
  };
}

const OPEN_STATE_KEY = "sidebar-open";

/** The open projects and folders of the sidebar, kept in the web view's storage. */
export const sidebarOpenState: OpenStateStorage = {
  load: () => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_STATE_KEY) ?? "null");
      const ids = (value: unknown) =>
        Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
      return saved && typeof saved === "object"
        ? { projectIds: ids(saved.projectIds), folderIds: ids(saved.folderIds) }
        : null;
    } catch {
      return null;
    }
  },
  save: (state) => localStorage.setItem(OPEN_STATE_KEY, JSON.stringify(state)),
};

export const appStore = createAppStore(tauriChatApi, tauriReplyStreamer, {
  registry: new VaultRegistry(tauriVaultStorage),
  maskingEnabled: savedMasking(),
  localModel: savedLocalModel,
  maskingRules: () => loadRules(),
  compaction: () => loadCompaction(localStorage),
  choosePath: async (suggestedName) =>
    save({
      defaultPath: suggestedName,
      filters: [{ name: "Export", extensions: [extensionOf(suggestedName)] }],
    }),
  runTool: (name, argumentsJson) => invoke<string>("run_tool", { name, arguments: argumentsJson }),
  openState: sidebarOpenState,
  saveMaskingEnabled: (enabled) => localStorage.setItem(MASKING_KEY, enabled ? "on" : "off"),
});

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
