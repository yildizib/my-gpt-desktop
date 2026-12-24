import { useEffect, useState } from "react";
import type { AuthMethod } from "../../lib/chat-types";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { useAppStore } from "../../store/use-app-store";
import { ApiKeyCard } from "./ApiKeyCard";
import { AppearanceTab } from "./AppearanceTab";
import { connectionCards } from "./connections";
import { OAuthCard } from "./OAuthCard";
import { SettingsTabs } from "./SettingsTabs";

function ConnectionsTab() {
  const [methods, setMethods] = useState<AuthMethod[]>([]);

  useEffect(() => {
    tauriChatApi.listAuthMethods().then(setMethods, () => setMethods([]));
  }, []);

  return (
    <>
      <h2>Connections</h2>
      <p className="sub">API keys are stored in the system keychain, never in the chat database.</p>
      <div className="group-title flush">OpenAI</div>
      {connectionCards(methods).map((method) =>
        method === "oauth" ? <OAuthCard key={method} /> : <ApiKeyCard key={method} />,
      )}
    </>
  );
}

function PluginsTab() {
  return (
    <>
      <h2>Plugins</h2>
      <p className="sub">
        Extensions are TypeScript plugins that run isolated and only get the permissions listed
        here.
      </p>
      <div className="card">
        <p>No plugins are installed yet.</p>
      </div>
    </>
  );
}

export function SettingsPage() {
  const tab = useAppStore((state) => state.settingsTab);
  const setSettingsTab = useAppStore((state) => state.setSettingsTab);

  return (
    <>
      <div className="head">
        <h1>Settings</h1>
      </div>
      <div className="page">
        <div className="wrap">
          <SettingsTabs active={tab} onSelect={setSettingsTab} />
          {tab === "connections" && <ConnectionsTab />}
          {tab === "plugins" && <PluginsTab />}
          {tab === "appearance" && <AppearanceTab />}
        </div>
      </div>
    </>
  );
}
