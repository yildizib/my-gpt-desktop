import { useEffect, useState } from "react";
import type { HostTest, SshHost, ToolsApi } from "../../lib/tools-api";
import { validateHost } from "./tools-validation";

const NEW_HOST: SshHost = { name: "", host: "", user: "", port: 22, enabled: true };

function HostCard({
  saved,
  otherNames,
  api,
  onSave,
  onDelete,
}: {
  /** `null` for a host that is being added. */
  saved: SshHost | null;
  otherNames: string[];
  api: ToolsApi;
  onSave(host: SshHost): Promise<void>;
  onDelete(): void;
}) {
  const [draft, setDraft] = useState<SshHost>(saved ?? NEW_HOST);
  const [result, setResult] = useState<HostTest | null>(null);
  const [busy, setBusy] = useState(false);
  const problems = validateHost(draft, otherNames);
  const invalid = Object.keys(problems).length > 0;
  const dirty = !saved || JSON.stringify(saved) !== JSON.stringify(draft);

  const edit = (patch: Partial<SshHost>) => {
    setDraft({ ...draft, ...patch });
    setResult(null);
  };

  async function test() {
    if (!saved) return;
    setBusy(true);
    try {
      setResult(await api.testSshHost(saved.name));
    } catch (error) {
      setResult({ status: "failed", message: String(error) });
    } finally {
      setBusy(false);
    }
  }

  async function trust() {
    if (!saved) return;
    try {
      await api.trustSshHost(saved.name);
      await test();
    } catch (error) {
      setResult({ status: "failed", message: String(error) });
    }
  }

  const field = (key: keyof SshHost, label: string, flex = "1") => (
    <label className="field stack" style={{ flex }}>
      <span>{label}</span>
      <input
        aria-label={label}
        spellCheck={false}
        value={String(draft[key])}
        onChange={(event) =>
          edit({ [key]: key === "port" ? Number(event.target.value) : event.target.value })
        }
      />
      {problems[key] && (
        <span role="alert" style={{ color: "var(--danger)" }}>
          {problems[key]}
        </span>
      )}
    </label>
  );

  return (
    <div className="card" data-testid="ssh-host">
      <div className="card-h">
        <h3>{saved?.name || "New host"}</h3>
        <span className="sp" />
        {saved && (
          <button
            type="button"
            role="switch"
            aria-checked={saved.enabled}
            aria-label={`Allow host ${saved.name}`}
            className={saved.enabled ? "switch on" : "switch"}
            disabled={dirty}
            onClick={() => void onSave({ ...saved, enabled: !saved.enabled })}
          />
        )}
      </div>
      <div className="field">
        {field("name", "Name")}
        {field("host", "Host")}
      </div>
      <div className="field">
        {field("user", "User")}
        {field("port", "Port", "0 0 120px")}
      </div>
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
          onClick={() => void onSave({ ...draft, name: draft.name.trim() })}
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

/** The SSH hosts the model may use: add, edit, switch, test and delete. */
export function SshHostsSection({ api }: { api: ToolsApi }) {
  const [hosts, setHosts] = useState<SshHost[]>([]);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listSshHosts().then(setHosts, (reason) => setError(String(reason)));
  }, [api]);

  async function persist(next: SshHost[]) {
    try {
      await api.saveSshHosts(next);
      setHosts(next);
      setError(null);
    } catch (reason) {
      setError(String(reason));
      throw reason;
    }
  }

  return (
    <>
      <div className="group-title flush">SSH hosts</div>
      <p className="sub">
        The model can run a command only on a host listed here and switched on, and only after you
        allow that command. Keys come from your SSH agent; no password is stored or asked.
      </p>
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      {hosts.map((host) => (
        <HostCard
          key={host.name}
          saved={host}
          api={api}
          otherNames={hosts.filter((other) => other !== host).map((other) => other.name)}
          onSave={(next) => persist(hosts.map((item) => (item === host ? next : item)))}
          onDelete={() => void persist(hosts.filter((item) => item !== host))}
        />
      ))}
      {adding && (
        <HostCard
          saved={null}
          api={api}
          otherNames={hosts.map((host) => host.name)}
          onSave={async (next) => {
            await persist([...hosts, next]);
            setAdding(false);
          }}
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
