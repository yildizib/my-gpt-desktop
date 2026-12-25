/** How the local Ollama model is set up. Saved in the web view's storage, restored after a restart. */
export interface LocalModelSettings {
  enabled: boolean;
  address: string;
  /** The installed model chosen for masking help; empty until one is picked. */
  model: string;
  /** The user confirmed that a server on another computer may see the text. */
  allowRemote: boolean;
  /** The user allowed models that Ollama runs on its servers (text sent to them leaves this computer). */
  allowCloud: boolean;
  /** The user's instruction for the local model; empty means the built-in default. */
  skill: string;
}

export const DEFAULT_LOCAL_MODEL: LocalModelSettings = {
  enabled: false,
  address: "http://127.0.0.1:11434",
  model: "",
  allowRemote: false,
  allowCloud: false,
  skill: "",
};

const STORAGE_KEY = "localModel";

export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): SettingsStorage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

/** Reads the saved setup; anything missing or damaged falls back to the defaults. */
export function loadLocalModelSettings(
  storage: SettingsStorage | null = defaultStorage(),
): LocalModelSettings {
  try {
    const saved = JSON.parse(
      storage?.getItem(STORAGE_KEY) ?? "null",
    ) as Partial<LocalModelSettings>;
    if (saved === null || typeof saved !== "object") return DEFAULT_LOCAL_MODEL;
    return {
      enabled: saved.enabled === true,
      address:
        typeof saved.address === "string" && saved.address
          ? saved.address
          : DEFAULT_LOCAL_MODEL.address,
      model: typeof saved.model === "string" ? saved.model : "",
      allowRemote: saved.allowRemote === true,
      allowCloud: saved.allowCloud === true,
      skill: typeof saved.skill === "string" ? saved.skill : "",
    };
  } catch {
    return DEFAULT_LOCAL_MODEL;
  }
}

export function saveLocalModelSettings(
  settings: LocalModelSettings,
  storage: SettingsStorage | null = defaultStorage(),
): void {
  storage?.setItem(STORAGE_KEY, JSON.stringify(settings));
}
