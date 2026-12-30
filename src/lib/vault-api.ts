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

type Invoke = (...args: unknown[]) => Promise<unknown>;

/**
 * Calls `onLocked` whenever any command fails because the vault is closed, whichever screen made
 * the call. Returns a function that removes the watch.
 */
export function watchForLockedVault(onLocked: () => void): () => void {
  const internals = (window as unknown as { __TAURI_INTERNALS__?: { invoke?: Invoke } })
    .__TAURI_INTERNALS__;
  const original = internals?.invoke;
  if (!internals || !original) return () => {};
  const watched: Invoke = async (...args) => {
    try {
      return await original.apply(internals, args);
    } catch (error) {
      if (String(error).includes(VAULT_LOCKED_MESSAGE)) onLocked();
      throw error;
    }
  };
  internals.invoke = watched;
  return () => {
    if (internals.invoke === watched) internals.invoke = original;
  };
}
