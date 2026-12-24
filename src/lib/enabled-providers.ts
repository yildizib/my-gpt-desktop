/** The providers the user can reach. A provider that is switched off stays in the code. */
export type ProviderKey = "openai" | "gemini" | "claude";

const STORAGE_KEY = "enabledProviders";
const DEFAULT_ENABLED: ProviderKey[] = ["openai"];
const ALL: ProviderKey[] = ["openai", "gemini", "claude"];

/** The part of localStorage this needs, so tests can use a plain object. */
export interface ProviderStorage {
  getItem(key: string): string | null;
}

/**
 * Only OpenAI is on by default. Gemini and Claude come back once their real-account checks (E07)
 * pass: switch them on by storing `openai,gemini,claude` under "enabledProviders".
 */
export function enabledProviders(
  storage: ProviderStorage | null = defaultStorage(),
): ProviderKey[] {
  const stored = storage?.getItem(STORAGE_KEY);
  if (!stored) return DEFAULT_ENABLED;
  const chosen = ALL.filter((key) => stored.split(",").includes(key));
  return chosen.length > 0 ? chosen : DEFAULT_ENABLED;
}

export function providerOfModel(modelId: string): ProviderKey {
  if (modelId.startsWith("claude")) return "claude";
  if (modelId.startsWith("gemini")) return "gemini";
  return "openai";
}

export function isModelEnabled(modelId: string, enabled: ProviderKey[] = enabledProviders()) {
  // a local model belongs to no cloud provider, so a provider switch cannot hide it
  return modelId.startsWith("ollama:") || enabled.includes(providerOfModel(modelId));
}

function defaultStorage(): ProviderStorage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}
