import { useEffect, useState } from "react";
import type { HostTest, SshAuth, SshHost, ToolsApi } from "../../lib/tools-api";
import { validateHost } from "./tools-validation";

const UNGROUPED = "Ungrouped";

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

function HostCard({
  saved,
  secretSaved,
  otherNames,
  groups,
  api,
  onSave,
  onClearSecret,
  onDelete,
}: {
  /** `null` for a host that is being added. */
  saved: SshHost | null;
  secretSaved: boolean;
  otherNames: string[];
  groups: string[];
  api: ToolsApi;
  /** `secret` is a new password or passphrase to put in the keychain, or empty to keep what is there. */
  onSave(host: SshHost, secret: string): Promise<void>;
  onClearSecret(): Promise<void>;
  onDelete(): void;
}) {
  const [draft, setDraft] = useState<SshHost>(saved ?? NEW_HOST);
  const [secret, setSecret] = useState("");
  const [result, setResult] = useState<HostTest | null>(null);
  const [busy, setBusy] = useState(false);
  const needsSecret = draft.auth === "password" && !secretSaved && secret === "";
  const problems = validateHost(draft, otherNames, needsSecret);
  const invalid = Object.keys(problems).length > 0;
  const dirty = !saved || secret !== "" || JSON.stringify(saved) !== JSON.stringify(draft);

  const edit = (patch: Partial<SshHost>) => {
    setDraft({ ...draft, ...patch });
    setResult(null);
  };

  async function test() {
    if (!saved) return;
    setBusy(true);
    try {
      setResult(await api.testSshHost(saved.id));
    } catch (error) {
      setResult({ status: "failed", message: String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function trust() {
    if (!saved) return;
    try {
      await api.trustSshHost(saved.id);
      await test();
    } catch (error) {
      setResult({ status: "failed", message: String(error) });
    }
  }

  const problem = (key: string) =>
    problems[key] && (
      <span role="alert" style={{ color: "var(--danger)" }}>
        {problems[key]}
      </span>
    );

  const secretLabel = draft.auth === "key" ? "Key passphrase (optional)" : "Password";

  return (
    <div className="card" data-testid="ssh-host">
      <div className="card-h">
        <h3>
          {saved ? `#${saved.id} ${saved.name}` : "New host"}
          {saved && (
            <span className="sub" style={{ marginLeft: 8 }}>
              Tell the chat “ssh #{saved.id}” to use it
            </span>
          )}
        </h3>
        <span className="sp" />
        {saved && (
          <button
            type="button"
            role="switch"
            aria-checked={saved.enabled}
            aria-label={`Allow host ${saved.name}`}
            className={saved.enabled ? "switch on" : "switch"}
            disabled={dirty}
            onClick={() => void onSave({ ...saved, enabled: !saved.enabled }, "")}
          />
        )}
      </div>
      <div className="field">
        <label className="field stack" style={{ flex: "0 0 150px" }}>
          <span>Name</span>
          <input
            aria-label="Name"
            value={draft.name}
            onChange={(event) => edit({ name: event.target.value })}
          />
          {problem("name")}
        </label>
        <label className="field stack" style={{ flex: "0 0 150px" }}>
          <span>Group</span>
          <select
            aria-label="Group"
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
        </label>
      </div>
      <div className="field">
        <label className="field stack" style={{ flex: "0 0 210px" }}>
          <span>Host</span>
          <input
            aria-label="Host"
            spellCheck={false}
            value={draft.host}
            onChange={(event) => edit({ host: event.target.value })}
          />
          {problem("host")}
        </label>
        <label className="field stack" style={{ flex: "0 0 110px" }}>
          <span>User</span>
          <input
            aria-label="User"
            spellCheck={false}
            value={draft.user}
            onChange={(event) => edit({ user: event.target.value })}
          />
          {problem("user")}
        </label>
        <label className="field stack" style={{ flex: "0 0 64px" }}>
          <span>Port</span>
          <input
            aria-label="Port"
            inputMode="numeric"
            value={String(draft.port)}
            onChange={(event) => edit({ port: Number(event.target.value) })}
          />
          {problem("port")}
        </label>
      </div>
      <div className="field">
        <label className="field stack" style={{ flex: "0 0 210px" }}>
          <span>Login</span>
          <select
            aria-label="Login"
            value={draft.auth}
            onChange={(event) => edit({ auth: event.target.value as SshAuth })}
          >
            {(Object.keys(AUTH_LABELS) as SshAuth[]).map((auth) => (
              <option key={auth} value={auth}>
                {AUTH_LABELS[auth]}
              </option>
            ))}
          </select>
        </label>
        {draft.auth === "key" && (
          <label className="field stack" style={{ flex: "0 0 260px" }}>
            <span>Key file path</span>
            <input
              aria-label="Key file path"
              spellCheck={false}
              placeholder="/Users/you/.ssh/id_ed25519"
              value={draft.keyPath}
              onChange={(event) => edit({ keyPath: event.target.value })}
            />
            {problem("keyPath")}
          </label>
        )}
        {draft.auth !== "agent" && (
          <label className="field stack" style={{ flex: "0 0 200px" }}>
            <span>{secretLabel}</span>
            <input
              aria-label={secretLabel}
              type="password"
              autoComplete="new-password"
              placeholder={secretSaved ? "Saved in the keychain" : ""}
              value={secret}
              onChange={(event) => {
                setSecret(event.target.value);
                setResult(null);
              }}
            />
            {problem("secret")}
          </label>
        )}
      </div>
      {draft.auth !== "agent" && (
        <p className="sub">
          {secretSaved
            ? "A secret is saved in the system keychain. Type a new one to replace it."
            : "It will be saved in the system keychain, never in a file, and the model never sees it."}
          {secretSaved && saved && (
            <button
              type="button"
              className="btn"
              style={{ marginLeft: 8 }}
              onClick={() => void onClearSecret()}
            >
              Remove saved secret
            </button>
          )}
        </p>
      )}
      {result && (
        <p role="status" data-testid="ssh-test-result">
          {result.message}
        </p>
      )}
      <div className="field end">
        {result?.status === "unknown_key" && (
          <button type="button" className="btn" onClick={() => void trust()}>
            Trust this host key
          </button>
        )}
        <button
          type="button"
          className="btn"
          disabled={!saved || dirty || busy}
          title={dirty ? "Save your changes first" : undefined}
          onClick={() => void test()}
        >
          {busy ? "Testing…" : "Test"}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={invalid || !dirty}
          onClick={() => {
            void onSave({ ...draft, name: draft.name.trim() }, secret).then(() => setSecret(""));
          }}
        >
          Save
        </button>
        <button type="button" className="btn danger" onClick={onDelete}>
          {saved ? "Delete" : "Cancel"}
        </button>
      </div>
    </div>
  );
}

/** The SSH hosts the model may use: add, edit, switch, test and delete, sorted into groups. */
export function SshHostsSection({ api }: { api: ToolsApi }) {
  const [hosts, setHosts] = useState<SshHost[]>([]);
  const [withSecret, setWithSecret] = useState<number[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [newGroup, setNewGroup] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listSshHosts().then(setHosts, (reason) => setError(String(reason)));
    api.sshHostsWithSecret().then(setWithSecret, () => setWithSecret([]));
    api.sshGroups().then(setGroups, () => setGroups([]));
  }, [api]);

  async function persist(
    next: SshHost[],
    secretFor: (saved: SshHost[]) => [number, string] | null,
  ) {
    try {
      const before = new Set(hosts.map((host) => host.id));
      const savedList = await api.saveSshHosts(next);
      const entry = secretFor(savedList.filter((host) => !before.has(host.id)));
      if (entry) await api.setSshSecret(...entry);
      setHosts(savedList);
      setWithSecret(await api.sshHostsWithSecret());
      setError(null);
    } catch (reason) {
      setError(String(reason));
      throw reason;
    }
  }

  const sections = [...groups, UNGROUPED]
    .map((group) => ({
      group,
      hosts: hosts.filter((host) => (host.group || UNGROUPED) === group),
    }))
    .filter((section) => section.hosts.length > 0);

  async function changeGroups(change: Promise<string[]>) {
    try {
      setGroups(await change);
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }

  return (
    <>
      <div className="group-title flush">SSH hosts</div>
      <p className="sub">
        The model can run a command only on a host listed here and switched on, and only after you
        allow that command. It names a host by its number and never sees an address, a password or a
        key: the app logs in itself.
      </p>
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      <div className="card" data-testid="ssh-groups">
        <div className="card-h">
          <h3>Groups</h3>
        </div>
        <p className="sub">Groups only sort the list. A group with hosts cannot be deleted.</p>
        {groups.map((group) => {
          const count = hosts.filter((host) => host.group === group).length;
          return (
            <div className="field" key={group} data-testid="ssh-group-row">
              <span style={{ flex: "0 0 160px" }}>{group}</span>
              <span className="sub">{count === 1 ? "1 host" : `${count} hosts`}</span>
              <span className="sp" />
              <button
                type="button"
                className="btn danger"
                disabled={count > 0}
                title={count > 0 ? "Move or delete its hosts first" : undefined}
                aria-label={`Delete group ${group}`}
                onClick={() => void changeGroups(api.deleteSshGroup(group))}
              >
                Delete
              </button>
            </div>
          );
        })}
        <div className="field">
          <input
            aria-label="New group name"
            placeholder="New group"
            style={{ flex: "0 0 160px" }}
            value={newGroup}
            onChange={(event) => setNewGroup(event.target.value)}
          />
          <button
            type="button"
            className="btn"
            disabled={newGroup.trim() === ""}
            onClick={() => {
              void changeGroups(api.addSshGroup(newGroup)).then(() => setNewGroup(""));
            }}
          >
            Add group
          </button>
        </div>
      </div>
      {sections.map((section) => (
        <div key={section.group} data-testid="ssh-group" data-group={section.group}>
          <div className="group-title">{section.group}</div>
          {section.hosts.map((host) => (
            <HostCard
              key={host.id}
              saved={host}
              api={api}
              groups={groups}
              secretSaved={withSecret.includes(host.id)}
              otherNames={hosts.filter((other) => other !== host).map((other) => other.name)}
              onSave={(next, secret) =>
                persist(
                  hosts.map((item) => (item === host ? next : item)),
                  () => (secret ? [host.id, secret] : null),
                )
              }
              onClearSecret={async () => {
                await api.clearSshSecret(host.id);
                setWithSecret(await api.sshHostsWithSecret());
              }}
              onDelete={() =>
                void persist(
                  hosts.filter((item) => item !== host),
                  () => null,
                )
              }
            />
          ))}
        </div>
      ))}
      {adding && (
        <HostCard
          saved={null}
          api={api}
          groups={groups}
          secretSaved={false}
          otherNames={hosts.map((host) => host.name)}
          onSave={async (next, secret) => {
            await persist([...hosts, next], (created) =>
              secret && created[0] ? [created[0].id, secret] : null,
            );
            setAdding(false);
          }}
          onClearSecret={async () => undefined}
          onDelete={() => setAdding(false)}
        />
      )}
      {hosts.length === 0 && !adding && (
        <div className="card">
          <p>No hosts yet: the model cannot reach any machine.</p>
        </div>
      )}
      <div className="field">
        <button
          type="button"
          className="btn primary"
          disabled={adding}
          onClick={() => setAdding(true)}
        >
          Add host
        </button>
      </div>
    </>
  );
}
