import { useEffect, useState } from "react";
import type { ToolsApi, WebSettings } from "../../lib/tools-api";

/** Turns the web tools on or off and sets where searches go. Off until the user turns it on. */
export function WebAccessSection({ api }: { api: ToolsApi }) {
  const [saved, setSaved] = useState<WebSettings | null>(null);
  const [address, setAddress] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api.getWebSettings().then(
      (settings) => {
        setSaved(settings);
        setAddress(settings.searxng);
      },
      (reason) => setMessage({ ok: false, text: String(reason) }),
    );
  }, [api]);

  async function persist(next: WebSettings) {
    try {
      await api.saveWebSettings(next);
      setSaved({ ...next, searxng: next.searxng.trim().replace(/\/+$/, "") });
      setMessage({ ok: true, text: "Saved." });
    } catch (reason) {
      setMessage({ ok: false, text: String(reason) });
    }
  }

  if (!saved) return null;
  const dirty = address.trim().replace(/\/+$/, "") !== saved.searxng;
  return (
    <>
      <div className="group-title">Web access</div>
      <p className="sub">
        Lets the model read a public web page (web_fetch) and search the web (web_search). Pages on
        this computer or your local network are never opened. What the model sends goes out as it
        wrote it, with placeholders instead of your private values, and what comes back is masked.
      </p>
      <div className="card" data-testid="web-access">
        <div className="card-h">
          <h3>Web tools</h3>
          <span className="sp" />
          <button
            type="button"
            role="switch"
            aria-checked={saved.enabled}
            aria-label="Use web access"
            className={saved.enabled ? "switch on" : "switch"}
            onClick={() => void persist({ ...saved, enabled: !saved.enabled })}
          />
        </div>
        <div className="field">
          <label className="field stack" style={{ flex: 1 }}>
            <span>SearXNG address (optional; empty searches with DuckDuckGo)</span>
            <input
              aria-label="SearXNG address"
              spellCheck={false}
              placeholder="http://localhost:8888"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                setMessage(null);
              }}
            />
          </label>
        </div>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            style={message.ok ? undefined : { color: "var(--danger)" }}
          >
            {message.text}
          </p>
        )}
        <div className="field end">
          <button
            type="button"
            className="btn primary"
            disabled={!dirty}
            onClick={() => void persist({ ...saved, searxng: address })}
          >
            Save
          </button>
        </div>
      </div>
    </>
  );
}
