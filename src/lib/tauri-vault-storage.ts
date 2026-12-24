import { invoke } from "@tauri-apps/api/core";
import type { VaultStorage } from "../lifecycle/mask-vault";

/** The vault of each chat lives in the SQLite database and is deleted with the chat. */
export const tauriVaultStorage: VaultStorage = {
  entries: (chatId) => invoke<[string, string][]>("vault_entries", { chatId }),
  save: (chatId, token, value) => invoke<void>("save_vault_entry", { chatId, token, value }),
};
