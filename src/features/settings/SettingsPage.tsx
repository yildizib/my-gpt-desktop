import { ApiKeyCard } from "./ApiKeyCard";

/** Settings screen. E02 T05 adds the tabs and the other sections around this Connections content. */
export function SettingsPage() {
  return (
    <>
      <div className="head">
        <h1>Settings</h1>
      </div>
      <div className="page">
        <div className="wrap">
          <h2>Connections</h2>
          <p className="sub">
            API keys are stored in the system keychain, never in the chat database.
          </p>
          <div className="group-title flush">OpenAI</div>
          <ApiKeyCard />
        </div>
      </div>
    </>
  );
}
