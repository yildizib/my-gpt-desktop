import { useState } from "react";
import type { McpServer, ToolsApi } from "../../lib/tools-api";
import { ConfirmDialog } from "./ConfirmDialog";
import { FormField } from "./FormField";
import { FormShell } from "./FormShell";
import { validateServer } from "./tools-validation";

const NEW_SERVER: McpServer = {
  name: "",
  transport: "stdio",
  command: "",
  args: [],
  url: "",
  enabled: true,
};

/** Adds a server, or changes, tests and deletes a saved one. */
export function McpServerForm({
  saved,
  otherNames,
  lastError,
  api,
  onSave,
  onDelete,
  onClose,
}: {
  /** `null` for a server that is being added. */
  saved: McpServer | null;
  otherNames: string[];
  lastError?: string;
  api: ToolsApi;
  onSave(server: McpServer): Promise<void>;
  onDelete(): Promise<void>;
  onClose(): void;
}) {
  const start = saved ?? NEW_SERVER;
  const startArgs = start.args.join(" ");
  const [draft, setDraft] = useState<McpServer>(start);
  const [argsText, setArgsText] = useState(startArgs);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    lastError ? `Last connection failed: ${lastError}` : null,
  );
  const [testFailed, setTestFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const current: McpServer = {
    ...draft,
    // untouched arguments stay exactly as they were saved
    args: argsText === startArgs ? start.args : argsText.split(/\s+/).filter(Boolean),
  };
  const dirty = JSON.stringify(start) !== JSON.stringify(current);
  const problems = validateServer(current, otherNames);
  const invalid = Object.keys(problems).length > 0;

  const clearMessages = () => {
    setResult(null);
    setError(null);
    setTestFailed(false);
  };

  const edit = (patch: Partial<McpServer>) => {
    setDraft({ ...draft, ...patch });
    clearMessages();
  };

  async function attempt(action: () => Promise<void>, isTest = false) {
    setBusy(true);
    clearMessages();
    try {
      await action();
    } catch (reason) {
      setError(String(reason));
      setTestFailed(isTest);
    } finally {
      setBusy(false);
    }
  }

  const test = () =>
    attempt(async () => {
      const names = await api.testMcpServer(current);
      setResult(
        names.length
          ? `Connected. Tools: ${names.join(", ")}.`
          : "Connected, but the server offers no tools.",
      );
    }, true);

  const save = () =>
    attempt(async () => {
      await onSave({ ...current, name: current.name.trim() });
      onClose();
    });

  return (
    <FormShell
      title={saved?.name ?? "New MCP server"}
      dirty={dirty}
      testId="mcp-server-form"
      onBack={onClose}
    >
      <fieldset className="form-part">
        <legend>Server</legend>
        <div className="form-grid">
          <FormField
            label="Kind"
            hint={
              draft.transport === "stdio"
                ? "The app starts the program and talks to it."
                : "The app connects to a server that is already running."
            }
          >
            {(control) => (
              <select
                {...control}
                value={draft.transport}
                onChange={(event) =>
                  edit({ transport: event.target.value as McpServer["transport"] })
                }
              >
                <option value="stdio">Program on this computer</option>
                <option value="http">Web address</option>
              </select>
            )}
          </FormField>
          <FormField label="Name" hint="How you recognise it in the list." problem={problems.name}>
            {(control) => (
              <input
                {...control}
                value={draft.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            )}
          </FormField>
          {draft.transport === "stdio" ? (
            <>
              <FormField
                key="command"
                label="Command"
                hint="The full path of the program."
                problem={problems.command}
              >
                {(control) => (
                  <input
                    {...control}
                    spellCheck={false}
                    placeholder="/usr/local/bin/files-mcp"
                    value={draft.command}
                    onChange={(event) => edit({ command: event.target.value })}
                  />
                )}
              </FormField>
              <FormField key="args" label="Arguments" hint="Optional, separated by spaces.">
                {(control) => (
                  <input
                    {...control}
                    spellCheck={false}
                    placeholder="--root /Users/you/Documents"
                    value={argsText}
                    onChange={(event) => {
                      setArgsText(event.target.value);
                      clearMessages();
                    }}
                  />
                )}
              </FormField>
            </>
          ) : (
            <FormField key="url" label="Address" problem={problems.url}>
              {(control) => (
                <input
                  {...control}
                  spellCheck={false}
                  placeholder="https://mcp.example.com/api"
                  value={draft.url}
                  onChange={(event) => edit({ url: event.target.value })}
                />
              )}
            </FormField>
          )}
        </div>
      </fieldset>
      {error && (
        <p
          className="form-result problem"
          role="alert"
          data-testid={testFailed ? "mcp-test-result" : undefined}
        >
          {error}
        </p>
      )}
      {result && (
        <p className="form-result ok" role="status" data-testid="mcp-test-result">
          {result}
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
          disabled={invalid || busy}
          onClick={() => void test()}
        >
          {busy ? "Working…" : "Test"}
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={invalid || !dirty || busy}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
      {deleting && saved && (
        <ConfirmDialog
          title="Delete this server?"
          text={`${saved.name} is removed from the list, and the model can no longer use its tools.`}
          confirmLabel="Delete server"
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
