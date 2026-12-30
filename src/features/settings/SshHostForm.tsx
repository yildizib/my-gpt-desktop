import { useState } from "react";
import type { HostTest, SshAuth, SshHost, ToolsApi } from "../../lib/tools-api";
import { ConfirmDialog } from "./ConfirmDialog";
import { FormField } from "./FormField";
import { FormShell } from "./FormShell";
import { UNGROUPED } from "./SshHostList";
import { validateHost } from "./tools-validation";

const NEW_HOST: SshHost = {
  id: 0,
  name: "",
  group: "",
  host: "",
  user: "",
  port: 22,
  auth: "agent",
  keyPath: "",
  enabled: true,
};

const AUTH_LABELS: Record<SshAuth, string> = {
  agent: "My SSH setup (agent)",
  key: "Key file",
  password: "Password",
};

const AUTH_HINTS: Record<SshAuth, string> = {
  agent: "Uses the SSH agent and ~/.ssh/config of this computer.",
  key: "Uses one private key file.",
  password: "The app types the password for you.",
};

/** Adds a host, or changes, tests and deletes a saved one. */
export function SshHostForm({
  saved,
  secretSaved,
  otherNames,
  groups,
  api,
  onSave,
  onClearSecret,
  onDelete,
  onClose,
}: {
  /** `null` while the host is new; it becomes the saved host after the first save. */
  saved: SshHost | null;
  secretSaved: boolean;
  otherNames: string[];
  groups: string[];
  api: ToolsApi;
  /**
   * Saves the host, then `secret` (a new password or passphrase, or empty to keep what is there).
   * Fails with the reason when one of the two could not be saved.
   */
  onSave(host: SshHost, secret: string): Promise<SshHost>;
  onClearSecret(): Promise<void>;
  onDelete(): Promise<void>;
  onClose(): void;
}) {
  const [draft, setDraft] = useState<SshHost>(saved ?? NEW_HOST);
  const [secret, setSecret] = useState("");
  const [result, setResult] = useState<HostTest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // a new host gets its number with the first save, also when its secret could not be saved
  const current: SshHost = { ...draft, id: saved?.id ?? 0 };
  const dirty = secret !== "" || JSON.stringify(saved ?? NEW_HOST) !== JSON.stringify(current);
  const needsSecret = draft.auth === "password" && !secretSaved && secret === "";
  const problems = validateHost(current, otherNames, needsSecret);
  const canSave = Object.keys(problems).length === 0 && dirty && !busy;
  const secretLabel = draft.auth === "key" ? "Key passphrase (optional)" : "Password";

  const edit = (patch: Partial<SshHost>) => {
    setDraft({ ...draft, ...patch });
    setResult(null);
    setError(null);
  };

  /** Runs one step after another with the buttons off, and shows why it failed. */
  async function attempt(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function save(): Promise<SshHost> {
    const next = await onSave({ ...current, name: current.name.trim() }, secret);
    setDraft(next);
    setSecret("");
    return next;
  }

  const saveAndClose = () =>
    attempt(async () => {
      await save();
      onClose();
    });

  const test = () =>
    attempt(async () => {
      setResult(null);
      const host = dirty || !saved ? await save() : saved;
      setResult(await api.testSshHost(host.id));
    });

  const trust = (id: number) =>
    attempt(async () => {
      await api.trustSshHost(id);
      setResult(await api.testSshHost(id));
    });

  return (
    <FormShell
      title={saved ? `#${saved.id} ${saved.name}` : "New SSH host"}
      dirty={dirty}
      testId="ssh-host-form"
      onBack={onClose}
    >
      {saved && <p className="sub">Tell the chat “ssh #{saved.id}” to use it.</p>}
      <fieldset className="form-part">
        <legend>Connection</legend>
        <div className="form-grid">
          <FormField label="Name" hint="How you recognise it in the list." problem={problems.name}>
            {(control) => (
              <input
                {...control}
                value={draft.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            )}
          </FormField>
          <FormField label="Group">
            {(control) => (
              <select
                {...control}
                value={draft.group}
                onChange={(event) => edit({ group: event.target.value })}
              >
                <option value="">{UNGROUPED}</option>
                {groups.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label="Host" hint="Name or IP address." problem={problems.host}>
            {(control) => (
              <input
                {...control}
                spellCheck={false}
                autoCapitalize="off"
                placeholder="server.example.com"
                value={draft.host}
                onChange={(event) => edit({ host: event.target.value })}
              />
            )}
          </FormField>
          <FormField label="User" problem={problems.user}>
            {(control) => (
              <input
                {...control}
                spellCheck={false}
                autoCapitalize="off"
                placeholder="deploy"
                value={draft.user}
                onChange={(event) => edit({ user: event.target.value })}
              />
            )}
          </FormField>
          <FormField label="Port" problem={problems.port}>
            {(control) => (
              <input
                {...control}
                className="narrow"
                inputMode="numeric"
                value={String(draft.port)}
                onChange={(event) => edit({ port: Number(event.target.value) })}
              />
            )}
          </FormField>
        </div>
      </fieldset>
      <fieldset className="form-part">
        <legend>Login</legend>
        <div className="form-grid">
          <FormField label="Login" hint={AUTH_HINTS[draft.auth]}>
            {(control) => (
              <select
                {...control}
                value={draft.auth}
                onChange={(event) => edit({ auth: event.target.value as SshAuth })}
              >
                {(Object.keys(AUTH_LABELS) as SshAuth[]).map((auth) => (
                  <option key={auth} value={auth}>
                    {AUTH_LABELS[auth]}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          {draft.auth === "key" && (
            <FormField label="Key file path" problem={problems.keyPath}>
              {(control) => (
                <input
                  {...control}
                  spellCheck={false}
                  placeholder="/Users/you/.ssh/id_ed25519"
                  value={draft.keyPath}
                  onChange={(event) => edit({ keyPath: event.target.value })}
                />
              )}
            </FormField>
          )}
          {draft.auth !== "agent" && (
            <FormField key={draft.auth} label={secretLabel} problem={problems.secret}>
              {(control) => (
                <input
                  {...control}
                  type="password"
                  autoComplete="new-password"
                  placeholder={secretSaved ? "Saved in the keychain" : ""}
                  value={secret}
                  onChange={(event) => {
                    setSecret(event.target.value);
                    setResult(null);
                    setError(null);
                  }}
                />
              )}
            </FormField>
          )}
        </div>
        {draft.auth !== "agent" && (
          <p className="form-text">
            {secretSaved
              ? "A secret is saved in the system keychain. Type a new one to replace it."
              : "It is saved in the system keychain, never in a file, and the model never sees it."}
            {secretSaved && saved && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => void attempt(onClearSecret)}
              >
                Remove saved secret
              </button>
            )}
          </p>
        )}
      </fieldset>
      {error && (
        <p className="form-result problem" role="alert">
          {error}
        </p>
      )}
      {result && (
        <p
          className={result.status === "ok" ? "form-result ok" : "form-result"}
          role="status"
          data-testid="ssh-test-result"
        >
          {result.message}
          {result.status === "unknown_key" && saved && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void trust(saved.id)}
            >
              Trust this host key
            </button>
          )}
        </p>
      )}
      <div className="form-actions">
        {saved && (
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => setDeleting(true)}
          >
            Delete
          </button>
        )}
        <span className="sp" />
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn"
          disabled={dirty || !saved ? !canSave : busy}
          onClick={() => void test()}
        >
          {busy ? "Working…" : dirty || !saved ? "Save and test" : "Test"}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!canSave}
          onClick={() => void saveAndClose()}
        >
          Save
        </button>
      </div>
      {deleting && saved && (
        <ConfirmDialog
          title="Delete this host?"
          text={`#${saved.id} ${saved.name} is removed from the list, with its saved password or passphrase.`}
          confirmLabel="Delete host"
          cancelLabel="Cancel"
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            setDeleting(false);
            void attempt(async () => {
              await onDelete();
              onClose();
            });
          }}
        />
      )}
    </FormShell>
  );
}
