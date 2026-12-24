import type { Model } from "./chat-types";
import { loadLocalModelSettings } from "./local-model-settings";
import { tauriOllamaApi } from "./tauri-ollama-api";

/** A chat on a model with this prefix is answered by the local Ollama server and by nothing else. */
export const LOCAL_MODEL_PREFIX = "ollama:";

export function isLocalModel(modelId: string): boolean {
  return modelId.startsWith(LOCAL_MODEL_PREFIX);
}

/** The installed Ollama models as chat models; none when the local model is off or Ollama is missing. */
export async function localModels(): Promise<Model[]> {
  if (!loadLocalModelSettings().enabled) return [];
  const { address, allowRemote } = loadLocalModelSettings();
  try {
    const status = await tauriOllamaApi.status(address, allowRemote);
    return status.models.map((name) => ({
      id: `${LOCAL_MODEL_PREFIX}${name}`,
      name: `${name} (local)`,
    }));
  } catch {
    return [];
  }
}
