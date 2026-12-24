import { useEffect, useState } from "react";
import type { OAuthStatus } from "../../lib/chat-types";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { useAppStore } from "../../store/use-app-store";

/** The "Sign in with ChatGPT" card. Tokens stay in the system keychain; only the email is shown. */
export function OAuthCard() {
  const refreshModels = useAppStore((state) => state.refreshModels);
  const [status, setStatus] = useState<OAuthStatus | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    tauriChatApi
      .oauthStatus()
      .then(setStatus)
      .catch((reason: unknown) => setError(String(reason)));
  }, []);

  async function signIn() {
    setWaiting(true);
    setError(null);
    try {
      setStatus(await tauriChatApi.oauthSignIn());
      await refreshModels();
    } catch (reason) {
      setError(String(reason));
    } finally {
      setWaiting(false);
    }
  }

  async function signOut() {
    try {
      const revoked = await tauriChatApi.oauthSignOut();
      setStatus({ signedIn: false, email: null });
      setError(revoked ? null : "Signed out here, but the sign-in could not be revoked at OpenAI.");
      await refreshModels();
    } catch (reason) {
      setError(String(reason));
    }
  }

  return (
    <div className="card">
      <div className="card-h">
        <h3>ChatGPT account</h3>
        <span className="badge">Primary</span>
        <span className="sp" />
        {status?.signedIn && (
          <span className="badge ok">Connected{status.email ? ` · ${status.email}` : ""}</span>
        )}
      </div>
      <p>Use your ChatGPT plan. Sign-in happens in your browser.</p>
      {error && (
        <p role="alert" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
      <div className="field end">
        {status?.signedIn ? (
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
          <button type="button" className="btn primary" onClick={() => void signIn()}>
            Continue with ChatGPT
          </button>
        )}
      </div>
    </div>
  );
}
