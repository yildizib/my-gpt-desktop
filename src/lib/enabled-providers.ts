/** The cloud providers of the app. Every one is always on; what is connected decides what is offered. */
export type ProviderKey = "openai" | "gemini" | "claude";

const ALL: ProviderKey[] = ["openai", "gemini", "claude"];

export function enabledProviders(): ProviderKey[] {
  return ALL;
}

export function providerOfModel(modelId: string): ProviderKey {
  if (modelId.startsWith("claude")) return "claude";
  if (modelId.startsWith("gemini")) return "gemini";
  return "openai";
}

export function isModelEnabled(modelId: string, enabled: ProviderKey[] = enabledProviders()) {
  // a local model belongs to no cloud provider
  return modelId.startsWith("ollama:") || enabled.includes(providerOfModel(modelId));
}
