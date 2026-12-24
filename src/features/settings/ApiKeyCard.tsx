import { useEffect, useState } from "react";
import type { ProviderId } from "../../lib/chat-types";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { useAppStore } from "../../store/use-app-store";

interface ApiKeyCardProps {
  provider: ProviderId;
  title: string;
  placeholder: string;
  description: string;
}

/** An API key card of the prototype. The key goes to the system keychain and is never shown again. */
export function ApiKeyCard({ provider, title, placeholder, description }: ApiKeyCardProps) {
  const refreshModels = useAppStore((state) => state.refreshModels);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tauriChatApi
      .hasApiKey(provider)
      .then(setConnected)
      .catch((reason: unknown) => setError(String(reason)));
  }, [provider]);

  async function change(action: () => Promise<void>, connectedAfter: boolean) {
    try {
      await action();
      setConnected(connectedAfter);
      setKey("");
      setError(null);
      await refreshModels();
    } catch (reason) {
      setError(String(reason));
    }
  }

  return (
    <div className="card">
      <div className="card-h">
        <h3>{title}</h3>
        <span className="sp" />
        {connected && <span className="badge ok">Connected</span>}
      </div>
      <p>{description}</p>
      <div className="field">
        <input
          type="password"
          aria-label={title}
          placeholder={placeholder}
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
            onClick={() => void change(() => tauriChatApi.deleteApiKey(provider), false)}
          >
            Disconnect
          </button>
        ) : (
          <button
            type="button"
            className="btn primary"
            disabled={key.trim() === ""}
            onClick={() => void change(() => tauriChatApi.saveApiKey(provider, key), true)}
          >
            Save key
          </button>
        )}
      </div>
    </div>
  );
}
