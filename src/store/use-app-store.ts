import { invoke } from "@tauri-apps/api/core";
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
import { type AppState, createAppStore } from "./app-store";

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
  };
}

export const appStore = createAppStore(tauriChatApi, tauriReplyStreamer, {
  registry: new VaultRegistry(tauriVaultStorage),
  maskingEnabled: savedMasking(),
  localModel: savedLocalModel,
  maskingRules: () => loadRules(),
  runTool: (name, argumentsJson) => invoke<string>("run_tool", { name, arguments: argumentsJson }),
  saveMaskingEnabled: (enabled) => localStorage.setItem(MASKING_KEY, enabled ? "on" : "off"),
});

export function useAppStore<T>(selector: (state: AppState) => T): T {
  return useStore(appStore, selector);
}
