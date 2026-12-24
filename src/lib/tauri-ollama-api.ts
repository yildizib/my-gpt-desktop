import { invoke } from "@tauri-apps/api/core";

export interface OllamaStatus {
  available: boolean;
  models: string[];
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
  ask: (address: string, allowRemote: boolean, model: string, prompt: string) =>
    invoke<OllamaAnswer>("ollama_ask", { address, allowRemote, model, prompt }),
};
