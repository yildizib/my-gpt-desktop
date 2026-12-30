import { useEffect, useRef, useState } from "react";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import type { ConnectionKind } from "./connections";
import { FormField } from "./FormField";
import { FormShell } from "./FormShell";
import { GoogleOAuthCard } from "./GoogleOAuthCard";

/** Adds a connection or replaces one. A saved key is never shown: the field starts empty. */
export function ConnectionForm({
  mode,
  kinds,
  onDone,
  onClose,
}: {
  mode: "add" | "update";
  kinds: ConnectionKind[];
  /** The connection was made or replaced. */
  onDone(): void;
  /** The form was left without a change. */
  onClose(): void;
}) {
  const [kindId, setKindId] = useState(kinds[0]?.id ?? "");
  const kind = kinds.find((item) => item.id === kindId) ?? kinds[0];
  const [key, setKey] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function signIn() {
    setWaiting(true);
    setError(null);
    try {
      await tauriChatApi.oauthSignIn();
      onDone();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWaiting(false);
    }
  }

  // "Update" of the ChatGPT account signs in again right away
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once when the form opens
  useEffect(() => {
    if (mode === "update" && kind?.id === "chatgpt" && !started.current) {
      started.current = true;
      void signIn();
    }
  }, []);

  async function saveKey() {
    if (!kind) return;
    setError(null);
    try {
      await tauriChatApi.saveApiKey(kind.provider, key);
      setKey("");
      onDone();
    } catch (reason) {
      setError(String(reason));
    }
  }

  if (!kind) return null;
  const title = mode === "add" ? "Add connection" : `Update ${kind.title}`;

  return (
    <FormShell title={title} dirty={key !== ""} testId="connection-form" onBack={onClose}>
      {mode === "add" && (
        <FormField label="Kind" hint="Only what is not connected yet is offered.">
          {(control) => (
            <select
              {...control}
              value={kind.id}
              onChange={(event) => {
                setKindId(event.target.value as ConnectionKind["id"]);
                setKey("");
                setError(null);
              }}
            >
              {kinds.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          )}
        </FormField>
      )}
      <p className="sub">{kind.description}</p>
      {kind.id === "google" ? (
        <GoogleOAuthCard />
      ) : kind.method === "oauth" ? (
        <div className="field end">
          {waiting ? (
            <>
              <span>Waiting for the browser…</span>
              <button
                type="button"
                className="btn"
                onClick={() => void tauriChatApi.oauthCancelSignIn()}
              >
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="btn primary" onClick={() => void signIn()}>
              Continue with ChatGPT
            </button>
          )}
        </div>
      ) : (
        <>
          <FormField
            label="API key"
            hint={
              mode === "update"
                ? "The saved key is not shown. A new key replaces it."
                : "It goes to the encrypted vault and is not shown again."
            }
          >
            {(control) => (
              <input
                {...control}
                type="password"
                placeholder={kind.placeholder}
                autoComplete="off"
                value={key}
                onChange={(event) => setKey(event.target.value)}
              />
            )}
          </FormField>
          <div className="field end">
            <button
              type="button"
              className="btn primary"
              disabled={key.trim() === ""}
              onClick={() => void saveKey()}
            >
              Save key
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="form-result problem" role="alert">
          {error}
        </p>
      )}
    </FormShell>
  );
}
