import type { Model } from "./chat-types";
import { loadLocalModelSettings } from "./local-model-settings";
import { tauriOllamaApi } from "./tauri-ollama-api";

/** A chat on a model with this prefix is answered by the local Ollama server and by nothing else. */
export const LOCAL_MODEL_PREFIX = "ollama:";

export function isLocalModel(modelId: string): boolean {
  return modelId.startsWith(LOCAL_MODEL_PREFIX);
}

/** The note shown next to a model that Ollama runs on its servers. */
export const CLOUD_LABEL = "cloud, not local";

/** Whether the name of an Ollama model says it runs on Ollama's servers (same rule as the core). */
export function isCloudModelName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return lower.endsWith(":cloud") || lower.endsWith("-cloud");
}

export interface OfferedModel {
  name: string;
  cloud: boolean;
}

/**
 * The models of a status that may be offered: cloud models only when the user allowed them, and
 * always marked as cloud. A model is a cloud model by its name or because the server says so.
 */
export function offeredModels(
  status: { models: string[]; cloudModels?: string[] },
  allowCloud: boolean,
): OfferedModel[] {
  const cloudNames = new Set(status.cloudModels ?? []);
  return status.models
    .map((name) => ({ name, cloud: cloudNames.has(name) || isCloudModelName(name) }))
    .filter((model) => allowCloud || !model.cloud);
}

/** The installed Ollama models as chat models; none when the local model is off or Ollama is missing. */
export async function localModels(): Promise<Model[]> {
  const settings = loadLocalModelSettings();
  if (!settings.enabled) return [];
  try {
    const status = await tauriOllamaApi.status(settings.address, settings.allowRemote);
    return offeredModels(status, settings.allowCloud).map(({ name, cloud }) => ({
      id: `${LOCAL_MODEL_PREFIX}${name}`,
      name: cloud ? `${name} (${CLOUD_LABEL})` : `${name} (local)`,
    }));
  } catch {
    return [];
  }
}
