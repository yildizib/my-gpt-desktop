import { useCallback, useEffect, useState } from "react";
import type { AuthMethod, ProviderId } from "../../lib/chat-types";
import { enabledProviders } from "../../lib/enabled-providers";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { useAppStore } from "../../store/use-app-store";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConnectionForm } from "./ConnectionForm";
import { type ConnectionKind, connectionKinds } from "./connections";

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
    return { connected: await tauriChatApi.hasApiKey(kind.provider), account: null };
  } catch {
    return NOT_CONNECTED;
  }
}

async function remove(kind: ConnectionKind): Promise<void> {
  if (kind.id === "chatgpt") await tauriChatApi.oauthSignOut();
  else if (kind.id === "google") await tauriChatApi.googleSignOut();
  else await tauriChatApi.deleteApiKey(kind.provider);
}

type Open = null | { mode: "add" } | { mode: "update"; kind: ConnectionKind };

/** What is connected, one row each; adding and updating happen in a form of their own. */
export function ConnectionsTab() {
  const refreshModels = useAppStore((state) => state.refreshModels);
  const [kinds, setKinds] = useState<ConnectionKind[]>([]);
  const [statuses, setStatuses] = useState<Record<string, Status>>({});
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState<Open>(null);
  const [deleting, setDeleting] = useState<ConnectionKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const providers: ProviderId[] = ["openai", "google", "anthropic"];
    const methods: Partial<Record<ProviderId, AuthMethod[]>> = {};
    await Promise.all(
      providers.map(async (provider) => {
        methods[provider] = await tauriChatApi.listAuthMethods(provider).catch(() => []);
      }),
    );
    const found = connectionKinds(enabledProviders(), methods);
    const entries = await Promise.all(
      found.map(async (kind) => [kind.id, await statusOf(kind)] as const),
    );
    setKinds(found);
    setStatuses(Object.fromEntries(entries));
    setLoaded(true);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const connected = kinds.filter((kind) => statuses[kind.id]?.connected);
  const addable = kinds.filter((kind) => !statuses[kind.id]?.connected);

  async function changed() {
    await refreshModels();
    await reload();
  }

  async function confirmDelete(kind: ConnectionKind) {
    setDeleting(null);
    try {
      await remove(kind);
      setError(null);
      await changed();
    } catch (reason) {
      setError(String(reason));
    }
  }

  if (open) {
    return (
      <ConnectionForm
        mode={open.mode}
        kinds={open.mode === "add" ? addable : [open.kind]}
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
          API keys are stored in the system keychain, never in the chat database.
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={!loaded || addable.length === 0}
          onClick={() => setOpen({ mode: "add" })}
        >
          Add connection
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
                {status.account ??
                  (kind.method === "apiKey" ? "Saved in the keychain" : "Signed in")}
              </span>
              <span className="sp" />
              <span className="badge ok">Connected</span>
              <button
                type="button"
                className="btn"
                aria-label={`Update ${kind.title}`}
                onClick={() => setOpen({ mode: "update", kind })}
              >
                Update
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
          <p>Nothing is connected yet. Choose Add connection to sign in or save an API key.</p>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.title}?`}
          text={
            deleting.method === "apiKey"
              ? "The saved key is removed from the keychain. Chats that use it cannot be answered until you add it again."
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
