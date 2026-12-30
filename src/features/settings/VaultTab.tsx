import { type FormEvent, useState } from "react";
import { vaultApi } from "../../lib/vault-api";
import { ConfirmDialog } from "./ConfirmDialog";
import { FormField } from "./FormField";

const MIN_PASSWORD = 8;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Manage the vault: lock it now, change the password, make a new recovery key, or start over. */
export function VaultTab() {
  const [newKey, setNewKey] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");

  async function run(action: () => Promise<void>) {
    setProblem("");
    try {
      await action();
    } catch (error) {
      setProblem(messageOf(error));
    }
  }

  return (
    <>
      <h2>Vault</h2>
      <p className="sub">
        The vault keeps your API keys and passwords in an encrypted file on this computer. It locks
        when the screen locks or the computer sleeps.
      </p>

      <div className="card">
        <div className="card-h">
          <h3>Lock now</h3>
          <span className="sp" />
          <button type="button" className="btn" onClick={() => void run(vaultApi.lock)}>
            Lock vault
          </button>
        </div>
      </div>

      <ChangePassword />

      <div className="card">
        <div className="card-h">
          <h3>Recovery key</h3>
          <span className="sp" />
          <button
            type="button"
            className="btn"
            onClick={() => void run(async () => setNewKey(await vaultApi.newRecoveryKey()))}
          >
            Create a new recovery key
          </button>
        </div>
        <p className="form-note">The old recovery key stops working.</p>
        {newKey && (
          <>
            <p className="modal-note">Write it down now. It is shown only once.</p>
            <div className="recovery-key" data-testid="new-recovery-key">
              {newKey}
            </div>
            <button type="button" className="btn" onClick={() => setNewKey(null)}>
              I have saved it
            </button>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Reset</h3>
          <span className="sp" />
          <button type="button" className="btn danger" onClick={() => setAsking(true)}>
            Reset vault
          </button>
        </div>
        <p className="form-note">Deletes the vault and every key and password in it.</p>
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Old keychain entries</h3>
        </div>
        <p className="form-note">
          Earlier versions stored secrets in the system keychain. They are not used any more. You
          can delete them in the system's own tool (Keychain Access, Credential Manager or
          Seahorse), under the name of this app.
        </p>
      </div>

      {problem && (
        <p className="form-note problem" role="alert">
          {problem}
        </p>
      )}

      {asking && (
        <ConfirmDialog
          title="Reset the vault?"
          text="This deletes the vault and every API key and password saved in it. It cannot be undone. You will create a new vault."
          confirmLabel="Delete and reset"
          cancelLabel="Cancel"
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            void run(vaultApi.reset);
          }}
        />
      )}
    </>
  );
}

function ChangePassword() {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setDone(false);
    if (password.length < MIN_PASSWORD) {
      setProblem(`The password needs at least ${MIN_PASSWORD} characters.`);
    } else if (password !== again) {
      setProblem("The two passwords are not the same.");
    } else {
      try {
        await vaultApi.changePassword(password);
        setPassword("");
        setAgain("");
        setProblem("");
        setDone(true);
      } catch (error) {
        setProblem(messageOf(error));
      }
    }
  }

  return (
    <form className="card" onSubmit={(event) => void submit(event)}>
      <div className="card-h">
        <h3>Change password</h3>
      </div>
      <FormField label="New password">
        {(control) => (
          <input
            {...control}
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        )}
      </FormField>
      <FormField label="Repeat the new password">
        {(control) => (
          <input
            {...control}
            type="password"
            autoComplete="new-password"
            value={again}
            onChange={(event) => setAgain(event.target.value)}
          />
        )}
      </FormField>
      {problem && (
        <span className="form-note problem" role="alert">
          {problem}
        </span>
      )}
      {done && <span className="form-note">The password was changed.</span>}
      <button type="submit" className="btn">
        Change password
      </button>
    </form>
  );
}
