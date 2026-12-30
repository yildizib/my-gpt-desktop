import type { Model } from "./chat-types";

/** The cloud providers of the app. What is connected decides which of them offer models. */
export type ProviderKey = "openai" | "gemini" | "claude";

export const ALL_PROVIDERS: ProviderKey[] = ["openai", "gemini", "claude"];

export function providerOfModel(modelId: string): ProviderKey {
  if (modelId.startsWith("claude")) return "claude";
  if (modelId.startsWith("gemini")) return "gemini";
  return "openai";
}

export interface ModelGroup {
  id: ProviderKey | "ollama";
  label: string;
  models: Model[];
}

const GROUPS: Array<Pick<ModelGroup, "id" | "label">> = [
  { id: "openai", label: "OpenAI" },
  { id: "gemini", label: "Gemini" },
  { id: "claude", label: "Claude" },
  { id: "ollama", label: "Ollama" },
];

/** Groups models by provider in a fixed order; a provider with no model has no group. */
export function groupModels(models: Model[]): ModelGroup[] {
  return GROUPS.map((group) => ({
    ...group,
    models: models.filter(
      (model) =>
        (model.id.startsWith("ollama:") ? "ollama" : providerOfModel(model.id)) === group.id,
    ),
  })).filter((group) => group.models.length > 0);
}
