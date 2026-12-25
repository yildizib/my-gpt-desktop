import { invoke } from "@tauri-apps/api/core";

export interface OllamaStatus {
  available: boolean;
  models: string[];
  /** The models in `models` that run on Ollama's servers, not on this computer. */
  cloudModels: string[];
  /** Why it is not available, in plain words. */
  detail: string | null;
}

export interface OllamaAnswer {
  text: string | null;
  error: string | null;
}

/** The local model server. The Rust core makes the requests; a missing server is a value, not an error. */
export const tauriOllamaApi = {
  status: (address: string, allowRemote: boolean) =>
    invoke<OllamaStatus>("ollama_status", { address, allowRemote }),
  ask: (
    address: string,
    allowRemote: boolean,
    allowCloud: boolean,
    model: string,
    prompt: string,
    images?: string[],
  ) =>
    invoke<OllamaAnswer>("ollama_ask", { address, allowRemote, allowCloud, model, prompt, images }),
};
