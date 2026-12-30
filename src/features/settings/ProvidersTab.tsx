import { useCallback, useEffect, useState } from "react";
import { providerOfModel } from "../../lib/enabled-providers";
import { loadLocalModelSettings, saveLocalModelSettings } from "../../lib/local-model-settings";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { tauriOllamaApi } from "../../lib/tauri-ollama-api";
import { useAppStore } from "../../store/use-app-store";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConnectionForm } from "./ConnectionForm";
import { ADDABLE_KINDS, type ConnectionKind, LISTED_KINDS } from "./connections";

interface Status {
  connected: boolean;
  account: string | null;
}

const NOT_CONNECTED: Status = { connected: false, account: null };

async function statusOf(kind: ConnectionKind): Promise<Status> {
  try {
    if (kind.id === "chatgpt") {
      const status = await tauriChatApi.oauthStatus();
      return { connected: status.signedIn, account: status.email };
    }
    if (kind.id === "google") {
      const status = await tauriChatApi.googleStatus();
      return { connected: status.signedIn, account: status.email };
    }
    if (kind.provider === "ollama") {
      const settings = loadLocalModelSettings();
      return { connected: settings.enabled, account: settings.address };
    }
    return { connected: await tauriChatApi.hasApiKey(kind.provider), account: null };
  } catch {
    return NOT_CONNECTED;
  }
}

async function remove(kind: ConnectionKind): Promise<void> {
  if (kind.id === "chatgpt") await tauriChatApi.oauthSignOut();
  else if (kind.id === "google") await tauriChatApi.googleSignOut();
  else if (kind.provider === "ollama") {
    // the address and the masking text stay; only the connection goes
    saveLocalModelSettings({ ...loadLocalModelSettings(), enabled: false, model: "" });
  } else await tauriChatApi.deleteApiKey(kind.provider);
}

function countText(count: number): string {
  return `✓ ${count} ${count === 1 ? "model" : "models"}`;
}

/** Asks the provider for its model list. The answer is a short line: the count, or why not. */
async function testKind(kind: ConnectionKind): Promise<string> {
  try {
    if (kind.provider === "ollama") {
      const settings = loadLocalModelSettings();
      const found = await tauriOllamaApi.status(settings.address, settings.allowRemote);
      return found.available
        ? countText(found.models.length)
        : (found.detail ?? "Ollama is not available.");
    }
    const key =
      kind.provider === "google" ? "gemini" : kind.provider === "anthropic" ? "claude" : "openai";
    const models = await tauriChatApi.listModels([key]);
    const own = models.filter(
      (model) => !model.id.startsWith("ollama:") && providerOfModel(model.id) === key,
    );
    return own.length > 0 ? countText(own.length) : "The provider returned no models.";
  } catch (reason) {
    return String(reason);
  }
}

type Open = null | { mode: "add" } | { mode: "update"; kind: ConnectionKind };

/** All providers in one place: what is connected, one row each, with its test, edit and delete. */
export function ProvidersTab() {
  const refreshModels = useAppStore((state) => state.refreshModels);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [tests, setTests] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [deleting, setDeleting] = useState<ConnectionKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const entries = await Promise.all(
      LISTED_KINDS.map(async (kind) => [kind.id, await statusOf(kind)] as const),
    );
    setStatuses(Object.fromEntries(entries));
    setLoaded(true);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const connected = LISTED_KINDS.filter((kind) => statuses[kind.id]?.connected);
  const addedIds = connected.map((kind) => kind.id);

  async function changed() {
    await refreshModels();
    await reload();
  }

  async function runTest(kind: ConnectionKind) {
    setTesting(kind.id);
    const result = await testKind(kind);
    setTests((current) => ({ ...current, [kind.id]: result }));
    setTesting(null);
  }

  async function confirmDelete(kind: ConnectionKind) {
    setDeleting(null);
    try {
      await remove(kind);
      setError(null);
      setTests((current) => ({ ...current, [kind.id]: "" }));
      await changed();
    } catch (reason) {
      setError(String(reason));
    }
  }

  if (open) {
    return (
      <ConnectionForm
        mode={open.mode}
        kinds={open.mode === "add" ? [...ADDABLE_KINDS] : [open.kind]}
        added={addedIds}
        onDone={() => {
          setOpen(null);
          void changed();
        }}
        onClose={() => {
          setOpen(null);
          void reload();
        }}
      />
    );
  }

  return (
    <>
      <div className="list-head">
        <p className="sub">
          API keys are stored in the encrypted vault, never in the chat database.
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={!loaded || ADDABLE_KINDS.every((kind) => addedIds.includes(kind.id))}
          onClick={() => setOpen({ mode: "add" })}
        >
          Add provider
        </button>
      </div>
      {error && (
        <p className="form-result problem" role="alert">
          {error}
        </p>
      )}
      <div className="items">
        {connected.map((kind) => {
          const status = statuses[kind.id] ?? NOT_CONNECTED;
          return (
            <div className="item" key={kind.id} data-testid="connection-row">
              <span className="item-name">{kind.title}</span>
              <span className="item-facts">
                {status.account ?? (kind.method === "apiKey" ? "Saved in the vault" : "Signed in")}
              </span>
              {tests[kind.id] && (
                <span className="item-facts" role="status">
                  {tests[kind.id]}
                </span>
              )}
              <span className="sp" />
              <span className="badge ok">Connected</span>
              <button
                type="button"
                className="btn"
                aria-label={`Test ${kind.title}`}
                disabled={testing === kind.id}
                onClick={() => void runTest(kind)}
              >
                {testing === kind.id ? "Testing…" : "Test"}
              </button>
              <button
                type="button"
                className="btn"
                aria-label={`Edit ${kind.title}`}
                onClick={() => setOpen({ mode: "update", kind })}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn danger"
                aria-label={`Delete ${kind.title}`}
                onClick={() => setDeleting(kind)}
              >
                Delete
              </button>
            </div>
          );
        })}
      </div>
      {loaded && connected.length === 0 && (
        <div className="card" data-testid="connections-empty">
          <p>
            Nothing is connected yet. Choose Add provider to sign in, save an API key or add Ollama.
          </p>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.title}?`}
          text={
            deleting.method === "apiKey"
              ? "The saved key is removed from the vault. Chats that use it cannot be answered until you add it again."
              : deleting.method === "address"
                ? "Ollama is no longer offered. Its models leave the model picker."
                : "You are signed out. Chats that use this account cannot be answered until you sign in again."
          }
          confirmLabel="Delete"
          cancelLabel="Keep it"
          onConfirm={() => void confirmDelete(deleting)}
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  );
}
