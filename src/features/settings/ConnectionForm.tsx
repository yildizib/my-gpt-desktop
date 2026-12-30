import { useEffect, useRef, useState } from "react";
import { loadLocalModelSettings, saveLocalModelSettings } from "../../lib/local-model-settings";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import type { ConnectionKind } from "./connections";
import { FormField } from "./FormField";
import { FormShell } from "./FormShell";
import { GoogleOAuthCard } from "./GoogleOAuthCard";
import { SearchableSelect } from "./SearchableSelect";

/** Adds a connection or replaces one. A saved key is never shown: the field starts empty. */
export function ConnectionForm({
  mode,
  kinds,
  added = [],
  onDone,
  onClose,
}: {
  mode: "add" | "update";
  kinds: ConnectionKind[];
  /** The kinds that already exist; the Add menu shows them, but they cannot be chosen again. */
  added?: ConnectionKind["id"][];
  /** The connection was made or replaced. */
  onDone(): void;
  /** The form was left without a change. */
  onClose(): void;
}) {
  const [kindId, setKindId] = useState(
    (kinds.find((item) => !added.includes(item.id)) ?? kinds[0])?.id ?? "",
  );
  const kind = kinds.find((item) => item.id === kindId) ?? kinds[0];
  const [key, setKey] = useState("");
  const [address, setAddress] = useState(() => loadLocalModelSettings().address);
  const [allowRemote, setAllowRemote] = useState(() => loadLocalModelSettings().allowRemote);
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
    if (!kind || kind.provider === "ollama") return;
    setError(null);
    try {
      await tauriChatApi.saveApiKey(kind.provider, key);
      setKey("");
      onDone();
    } catch (reason) {
      setError(String(reason));
    }
  }

  function saveAddress() {
    saveLocalModelSettings({
      ...loadLocalModelSettings(),
      enabled: true,
      address: address.trim(),
      allowRemote,
    });
    onDone();
  }

  if (!kind) return null;
  const title = mode === "add" ? "Add provider" : `Edit ${kind.title}`;

  return (
    <FormShell title={title} dirty={key !== ""} testId="connection-form" onBack={onClose}>
      {mode === "add" && (
        <FormField label="Kind" hint="A kind that is already added cannot be added again.">
          {(control) => (
            <SearchableSelect
              id={control.id}
              label="Kind"
              items={kinds.map((item) => ({
                id: item.id,
                title: item.title,
                disabled: added.includes(item.id),
              }))}
              value={kind.id}
              onBlur={control.onBlur}
              onInput={control.onInput}
              onChange={(id) => {
                setKindId(id as ConnectionKind["id"]);
                setKey("");
                setError(null);
              }}
            />
          )}
        </FormField>
      )}
      <p className="sub">{kind.description}</p>
      {kind.id === "google" ? (
        <GoogleOAuthCard />
      ) : kind.method === "address" ? (
        <>
          <FormField label="Address" hint="Where Ollama listens. The default is this computer.">
            {(control) => (
              <input
                {...control}
                autoComplete="off"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
              />
            )}
          </FormField>
          <label className="check-row">
            <input
              type="checkbox"
              checked={allowRemote}
              onChange={(event) => setAllowRemote(event.target.checked)}
            />{" "}
            Allow a server on another computer
          </label>
          <p className="warn-line">It will see your real text.</p>
          <div className="field end">
            <button
              type="button"
              className="btn primary"
              disabled={address.trim() === ""}
              onClick={saveAddress}
            >
              Save address
            </button>
          </div>
        </>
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
