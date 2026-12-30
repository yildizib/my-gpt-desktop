import { invoke } from "@tauri-apps/api/core";

/** "none": no vault yet; "locked": it needs the password; "unlocked": it is open. */
export type VaultStatus = "none" | "locked" | "unlocked";

/** The text the core uses when a secret is asked for while the vault is closed. */
export const VAULT_LOCKED_MESSAGE = "vault is locked";

export const vaultApi = {
  status: () => invoke<VaultStatus>("vault_status"),
  /** Creates the vault; returns the recovery key, to be shown once. */
  create: (password: string) => invoke<string>("vault_create", { password }),
  unlock: (password: string) => invoke<void>("vault_unlock", { password }),
  unlockWithRecovery: (recoveryKey: string) =>
    invoke<void>("vault_unlock_with_recovery", { recoveryKey }),
  /** Closes the vault now; the unlock screen comes back. */
  lock: () => invoke<void>("vault_lock"),
  changePassword: (password: string) => invoke<void>("vault_change_password", { password }),
  /** Replaces the recovery key; returns the new one, to be shown once. */
  newRecoveryKey: () => invoke<string>("vault_new_recovery_key"),
  /** Deletes the vault and every secret in it. */
  reset: () => invoke<void>("vault_reset"),
};
