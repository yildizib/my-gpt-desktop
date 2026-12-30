import { useEffect, useState } from "react";
import type { McpServer, ToolsApi } from "../../lib/tools-api";
import { McpServerForm } from "./McpServerForm";
import { McpServerList } from "./McpServerList";

/** The MCP servers whose tools the model may use: a list, and a form to add or change one. */
export function McpServersSection({ api }: { api: ToolsApi }) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  /** The server in the form, "new" for one that is being added, or null for the list. */
  const [openServer, setOpenServer] = useState<McpServer | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listMcpServers().then(
      (list) => {
        setServers(list);
        setLoaded(true);
      },
      (reason) => setError(String(reason)),
    );
    api.mcpErrors().then(setErrors, () => setErrors({}));
  }, [api]);

  async function saveList(next: McpServer[]) {
    await api.saveMcpServers(next);
    setServers(next);
    setErrors({});
  }

  async function switchServer(server: McpServer) {
    setBusy(true);
    try {
      await saveList(
        servers.map((item) => (item === server ? { ...server, enabled: !server.enabled } : item)),
      );
      setError(null);
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy(false);
    }
  }

  if (openServer !== null) {
    const saved = openServer === "new" ? null : openServer;
    return (
      <McpServerForm
        saved={saved}
        api={api}
        lastError={saved ? errors[saved.name] : undefined}
        otherNames={servers.filter((server) => server !== saved).map((server) => server.name)}
        onSave={(next) =>
          saveList(
            saved
              ? servers.map((server) => (server === saved ? next : server))
              : [...servers, next],
          )
        }
        onDelete={() => saveList(servers.filter((server) => server !== saved))}
        onClose={() => setOpenServer(null)}
      />
    );
  }

  return (
    <>
      <div className="list-head">
        <p className="sub">
          The tools of a server that is switched on are offered to the model, and each call still
          needs your approval. A server starts only when a message is sent.
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={!loaded || busy}
          onClick={() => setOpenServer("new")}
        >
          Add server
        </button>
      </div>
      {error && (
        <p className="form-result problem" role="alert">
          {error}
        </p>
      )}
      <McpServerList
        servers={servers}
        errors={errors}
        busy={busy}
        onOpen={setOpenServer}
        onSwitch={(server) => void switchServer(server)}
      />
      {loaded && servers.length === 0 && (
        <div className="card">
          <p>No servers yet: the model has no MCP tools.</p>
        </div>
      )}
    </>
  );
}
