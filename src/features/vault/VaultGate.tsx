import { listen } from "@tauri-apps/api/event";
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import {
  VAULT_LOCKED_MESSAGE,
  type VaultStatus,
  vaultApi,
  watchForLockedVault,
} from "../../lib/vault-api";
import { useAppStore } from "../../store/use-app-store";

const MIN_PASSWORD = 8;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Keeps the app behind the vault: the first start creates it and shows the recovery key once,
 * later starts ask for the password. A secret read that finds the vault closed brings the
 * unlock screen back without losing what is on screen.
 */
export function VaultGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<VaultStatus | "loading">("loading");
  const [opened, setOpened] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const error = useAppStore((state) => state.error);
  const answerErrors = useAppStore((state) => state.answerErrors);

  const refresh = useCallback(async () => {
    try {
      setStatus(await vaultApi.status());
    } catch {
      setStatus("locked");
    }
  }, []);

  useEffect(() => {
    void refresh();
    return watchForLockedVault(() => void refresh());
  }, [refresh]);

  // the core locks the vault when the screen locks or the computer sleeps
  useEffect(() => {
    const stop = listen("vault-locked", () => void refresh());
    return () => void stop.then((unlisten) => unlisten()).catch(() => {});
  }, [refresh]);

  const lockedMentioned =
    (error?.includes(VAULT_LOCKED_MESSAGE) ?? false) ||
    Object.values(answerErrors).some((reason) => reason.includes(VAULT_LOCKED_MESSAGE));
  useEffect(() => {
    if (lockedMentioned) void refresh();
  }, [lockedMentioned, refresh]);

  useEffect(() => {
    if (status === "unlocked") setOpened(true);
  }, [status]);

  const gated = status !== "unlocked" || recoveryKey !== null;
  return (
    <>
      {opened && children}
      {status !== "loading" && gated && (
        <div className="overlay show vault-gate">
          <div className="modal" role="dialog" aria-modal="true" aria-label="Vault">
            {recoveryKey !== null ? (
              <RecoveryKey value={recoveryKey} onDone={() => setRecoveryKey(null)} />
            ) : status === "none" ? (
              <CreateVault
                onCreated={(key) => {
                  setRecoveryKey(key);
                  void refresh();
                }}
              />
            ) : (
              <UnlockVault onUnlocked={() => void refresh()} />
            )}
          </div>
        </div>
      )}
    </>
  );
}

function CreateVault({ onCreated }: { onCreated: (recoveryKey: string) => void }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setProblem(`The password needs at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (password !== again) {
      setProblem("The two passwords are not the same.");
      return;
    }
    setBusy(true);
    try {
      onCreated(await vaultApi.create(password));
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="modal-h">🔐 Create your vault</div>
      <div className="modal-b">
        <p className="modal-note">
          API keys and passwords are kept in an encrypted vault on this computer. Choose a password
          for it; you enter it once each time the app starts.
        </p>
        <label className="field stack">
          Password
          <input
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="field stack">
          Password again
          <input
            type="password"
            autoComplete="new-password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
          />
        </label>
        {problem && (
          <div className="error-bar" role="alert">
            {problem}
          </div>
        )}
      </div>
      <div className="modal-f">
        <span className="sp" />
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "Creating…" : "Create vault"}
        </button>
      </div>
    </form>
  );
}

function RecoveryKey({ value, onDone }: { value: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <div>
      <div className="modal-h">🗝 Your recovery key</div>
      <div className="modal-b">
        <p className="modal-note">
          If you forget the password, this key opens the vault. It is shown only now: write it down
          or save it in a safe place.
        </p>
        <code className="recovery-key" data-testid="recovery-key">
          {value}
        </code>
        <label className="field">
          <input
            type="checkbox"
            checked={saved}
            onChange={(event) => setSaved(event.target.checked)}
          />
          I have saved the recovery key
        </label>
      </div>
      <div className="modal-f">
        <span className="sp" />
        <button type="button" className="btn primary" disabled={!saved} onClick={onDone}>
          Continue
        </button>
      </div>
    </div>
  );
}

function UnlockVault({ onUnlocked }: { onUnlocked: () => void }) {
  const [useRecovery, setUseRecovery] = useState(false);
  const [secret, setSecret] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      if (useRecovery) await vaultApi.unlockWithRecovery(secret);
      else await vaultApi.unlock(secret);
      onUnlocked();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <div className="modal-h">🔒 Unlock your vault</div>
      <div className="modal-b">
        <label className="field stack">
          {useRecovery ? "Recovery key" : "Password"}
          <input
            type={useRecovery ? "text" : "password"}
            autoComplete="current-password"
            value={secret}
            onChange={(event) => setSecret(event.target.value)}
          />
        </label>
        {problem && (
          <div className="error-bar" role="alert">
            {problem}
          </div>
        )}
      </div>
      <div className="modal-f">
        <button
          type="button"
          className="link-btn"
          onClick={() => {
            setUseRecovery(!useRecovery);
            setSecret("");
            setProblem("");
          }}
        >
          {useRecovery ? "Use the password" : "Use the recovery key"}
        </button>
        <span className="sp" />
        <button type="submit" className="btn primary" disabled={busy || secret === ""}>
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </div>
    </form>
  );
}
