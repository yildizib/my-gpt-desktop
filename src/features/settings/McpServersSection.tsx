import { useEffect, useState } from "react";
import type { McpServer, ToolsApi } from "../../lib/tools-api";
import { validateServer } from "./tools-validation";

const NEW_SERVER: McpServer = {
  name: "",
  transport: "stdio",
  command: "",
  args: [],
  url: "",
  enabled: true,
};

function ServerCard({
  saved,
  otherNames,
  lastError,
  api,
  onSave,
  onDelete,
}: {
  saved: McpServer | null;
  otherNames: string[];
  lastError?: string;
  api: ToolsApi;
  onSave(server: McpServer): Promise<void>;
  onDelete(): void;
}) {
  const [draft, setDraft] = useState<McpServer>(saved ?? NEW_SERVER);
  const [argsText, setArgsText] = useState((saved?.args ?? []).join(" "));
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const current: McpServer = { ...draft, args: argsText.split(/\s+/).filter(Boolean) };
  const problems = validateServer(current, otherNames);
  const invalid = Object.keys(problems).length > 0;
  const dirty = !saved || JSON.stringify(saved) !== JSON.stringify(current);

  const edit = (patch: Partial<McpServer>) => {
    setDraft({ ...draft, ...patch });
    setResult(null);
  };

  async function test() {
    setBusy(true);
    try {
      const names = await api.testMcpServer(current);
      setResult({
        ok: true,
        text: names.length
          ? `Connected. Tools: ${names.join(", ")}.`
          : "Connected, but the server offers no tools.",
      });
    } catch (error) {
      setResult({ ok: false, text: String(error) });
    } finally {
      setBusy(false);
    }
  }

  const problem = (key: string) =>
    problems[key] && (
      <span role="alert" style={{ color: "var(--danger)" }}>
        {problems[key]}
      </span>
    );

  return (
    <div className="card" data-testid="mcp-server">
      <div className="card-h">
        <h3>{saved?.name || "New server"}</h3>
        <span className="sp" />
        {saved && (
          <button
            type="button"
            role="switch"
            aria-checked={saved.enabled}
            aria-label={`Use server ${saved.name}`}
            className={saved.enabled ? "switch on" : "switch"}
            disabled={dirty}
            onClick={() => void onSave({ ...saved, enabled: !saved.enabled })}
          />
        )}
      </div>
      <div className="field">
        <label className="field stack" style={{ flex: 1 }}>
          <span>Name</span>
          <input
            aria-label="Name"
            value={draft.name}
            onChange={(event) => edit({ name: event.target.value })}
          />
          {problem("name")}
        </label>
        <label className="field stack" style={{ flex: "0 0 140px" }}>
          <span>Kind</span>
          <select
            aria-label="Kind"
            value={draft.transport}
            onChange={(event) => edit({ transport: event.target.value as McpServer["transport"] })}
          >
            <option value="stdio">Program (stdio)</option>
            <option value="http">Web address (http)</option>
          </select>
        </label>
      </div>
      {draft.transport === "stdio" ? (
        <div className="field">
          <label className="field stack" style={{ flex: 1 }}>
            <span>Command (full path)</span>
            <input
              aria-label="Command"
              spellCheck={false}
              value={draft.command}
              onChange={(event) => edit({ command: event.target.value })}
            />
            {problem("command")}
          </label>
          <label className="field stack" style={{ flex: 1 }}>
            <span>Arguments</span>
            <input
              aria-label="Arguments"
              spellCheck={false}
              value={argsText}
              onChange={(event) => {
                setArgsText(event.target.value);
                setResult(null);
              }}
            />
          </label>
        </div>
      ) : (
        <div className="field">
          <label className="field stack" style={{ flex: 1 }}>
            <span>Address</span>
            <input
              aria-label="Address"
              spellCheck={false}
              value={draft.url}
              onChange={(event) => edit({ url: event.target.value })}
            />
            {problem("url")}
          </label>
        </div>
      )}
      {lastError && !result && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          Last connection failed: {lastError}
        </p>
      )}
      {result && (
        <p
          role={result.ok ? "status" : "alert"}
          data-testid="mcp-test-result"
          style={result.ok ? undefined : { color: "var(--danger)" }}
        >
          {result.text}
        </p>
      )}
      <div className="field end">
        <button
          type="button"
          className="btn"
          disabled={invalid || busy}
          onClick={() => void test()}
        >
          {busy ? "Testing…" : "Test"}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={invalid || !dirty}
          onClick={() => void onSave({ ...current, name: current.name.trim() })}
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

/** The MCP servers whose tools the model may use: add, edit, switch, test and delete. */
export function McpServersSection({ api }: { api: ToolsApi }) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listMcpServers().then(setServers, (reason) => setError(String(reason)));
    api.mcpErrors().then(setErrors, () => setErrors({}));
  }, [api]);

  async function persist(next: McpServer[]) {
    try {
      await api.saveMcpServers(next);
      setServers(next);
      setErrors({});
      setError(null);
    } catch (reason) {
      setError(String(reason));
      throw reason;
    }
  }

  return (
    <>
      <div className="group-title">MCP servers</div>
      <p className="sub">
        The tools of a server that is switched on are offered to the model, and each call still
        needs your approval. A server starts only when a message is sent.
      </p>
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      {servers.map((server) => (
        <ServerCard
          key={server.name}
          saved={server}
          api={api}
          lastError={errors[server.name]}
          otherNames={servers.filter((other) => other !== server).map((other) => other.name)}
          onSave={(next) => persist(servers.map((item) => (item === server ? next : item)))}
          onDelete={() => void persist(servers.filter((item) => item !== server))}
        />
      ))}
      {adding && (
        <ServerCard
          saved={null}
          api={api}
          otherNames={servers.map((server) => server.name)}
          onSave={async (next) => {
            await persist([...servers, next]);
            setAdding(false);
          }}
          onDelete={() => setAdding(false)}
        />
      )}
      {servers.length === 0 && !adding && (
        <div className="card">
          <p>No servers yet: the model has no MCP tools.</p>
        </div>
      )}
      <div className="field">
        <button
          type="button"
          className="btn primary"
          disabled={adding}
          onClick={() => setAdding(true)}
        >
          Add server
        </button>
      </div>
    </>
  );
}
