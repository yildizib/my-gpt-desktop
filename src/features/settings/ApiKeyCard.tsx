import { useEffect, useState } from "react";
import { tauriChatApi } from "../../lib/tauri-chat-api";

/** The OpenAI API key card of the prototype. The key goes to the system keychain and is never shown again. */
export function ApiKeyCard() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tauriChatApi
      .hasApiKey()
      .then(setConnected)
      .catch((reason: unknown) => setError(String(reason)));
  }, []);

  async function change(action: () => Promise<void>, connectedAfter: boolean) {
    try {
      await action();
      setConnected(connectedAfter);
      setKey("");
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }

  return (
    <div className="card">
      <div className="card-h">
        <h3>OpenAI API key</h3>
        <span className="sp" />
        {connected && <span className="badge ok">Connected</span>}
      </div>
      <p>Pay-as-you-go access with an API key.</p>
      <div className="field">
        <input
          type="password"
          aria-label="OpenAI API key"
          placeholder="sk-…"
          autoComplete="off"
          value={connected ? "••••••••••••••••" : key}
          disabled={connected === true}
          onChange={(event) => setKey(event.target.value)}
        />
      </div>
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      <div className="field end">
        {connected ? (
          <button
            type="button"
            className="btn danger"
            onClick={() => void change(() => tauriChatApi.deleteApiKey(), false)}
          >
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            className="btn primary"
            disabled={key.trim() === ""}
            onClick={() => void change(() => tauriChatApi.saveApiKey(key), true)}
          >
            Save key
          </button>
        )}
      </div>
    </div>
  );
}
