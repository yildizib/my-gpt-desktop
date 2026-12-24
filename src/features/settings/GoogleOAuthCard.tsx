import { useEffect, useState } from "react";
import type { GoogleStatus } from "../../lib/chat-types";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { useAppStore } from "../../store/use-app-store";

/**
 * Google sign-in for Gemini. The user brings their own Google Cloud "Desktop" OAuth client; the
 * client and the tokens stay in the system keychain, and only the email is shown.
 */
export function GoogleOAuthCard() {
  const refreshModels = useAppStore((state) => state.refreshModels);
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tauriChatApi
      .googleStatus()
      .then(setStatus)
      .catch((reason: unknown) => setError(String(reason)));
  }, []);

  async function attempt(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  const saveClient = () =>
    attempt(async () => {
      await tauriChatApi.googleSaveClient(clientId, clientSecret);
      setClientId("");
      setClientSecret("");
      setStatus(await tauriChatApi.googleStatus());
    });

  const signIn = () =>
    attempt(async () => {
      setWaiting(true);
      try {
        setStatus(await tauriChatApi.googleSignIn());
        await refreshModels();
      } finally {
        setWaiting(false);
      }
    });

  const signOut = () =>
    attempt(async () => {
      const revoked = await tauriChatApi.googleSignOut();
      setStatus(await tauriChatApi.googleStatus());
      if (!revoked) setError("Signed out here, but the sign-in could not be revoked at Google.");
      await refreshModels();
    });

  const removeClient = () =>
    attempt(async () => {
      await tauriChatApi.googleRemoveClient();
      setStatus(await tauriChatApi.googleStatus());
      await refreshModels();
    });

  return (
    <div className="card">
      <div className="card-h">
        <h3>Google account</h3>
        <span className="sp" />
        {status?.signedIn && (
          <span className="badge ok">Connected{status.email ? ` · ${status.email}` : ""}</span>
        )}
      </div>
      <p>
        Sign in with Google using your own Google Cloud OAuth client (type Desktop). Requests are
        billed to your Cloud project, not to a Google subscription.
      </p>
      {!status?.clientConfigured && (
        <>
          <div className="field">
            <input
              aria-label="Google client ID"
              placeholder="123456789-….apps.googleusercontent.com"
              autoComplete="off"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
            />
          </div>
          <div className="field">
            <input
              type="password"
              aria-label="Google client secret"
              placeholder="Client secret"
              autoComplete="off"
              value={clientSecret}
              onChange={(event) => setClientSecret(event.target.value)}
            />
          </div>
        </>
      )}
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      <div className="field end">
        {!status?.clientConfigured ? (
          <button
            type="button"
            className="btn primary"
            disabled={clientId.trim() === "" || clientSecret.trim() === ""}
            onClick={() => void saveClient()}
          >
            Save client
          </button>
        ) : status.signedIn ? (
          <button type="button" className="btn danger" onClick={() => void signOut()}>
            Sign out
          </button>
        ) : waiting ? (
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
          <>
            <button type="button" className="btn" onClick={() => void removeClient()}>
              Remove client
            </button>
            <button type="button" className="btn primary" onClick={() => void signIn()}>
              Sign in with Google
            </button>
          </>
        )}
      </div>
    </div>
  );
}
