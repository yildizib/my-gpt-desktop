import { useEffect, useState } from "react";
import type { AuthMethod, ProviderId } from "../../lib/chat-types";
import { enabledProviders, type ProviderKey } from "../../lib/enabled-providers";
import { tauriChatApi } from "../../lib/tauri-chat-api";
import { useAppStore } from "../../store/use-app-store";
import { ApiKeyCard } from "./ApiKeyCard";
import { AppearanceTab } from "./AppearanceTab";
import { ConfirmDialog } from "./ConfirmDialog";
import { connectionCards } from "./connections";
import { GoogleOAuthCard } from "./GoogleOAuthCard";
import { LocalModelCard } from "./LocalModelCard";
import { MaskingTab } from "./MaskingTab";
import { OAuthCard } from "./OAuthCard";
import { SettingsTabs } from "./SettingsTabs";
import { TagsTab } from "./TagsTab";
import { ToolsTab } from "./ToolsTab";

const PROVIDERS: {
  id: ProviderId;
  key: ProviderKey;
  name: string;
  title: string;
  placeholder: string;
  description: string;
}[] = [
  {
    id: "openai",
    key: "openai",
    name: "OpenAI",
    title: "OpenAI API key",
    placeholder: "sk-…",
    description: "Pay-as-you-go access with an API key.",
  },
  {
    id: "google",
    key: "gemini",
    name: "Gemini",
    title: "Gemini API key",
    placeholder: "AIza…",
    description: "Pay-as-you-go access to Gemini with a Google AI Studio API key.",
  },
  {
    id: "anthropic",
    key: "claude",
    name: "Claude",
    title: "Claude API key",
    placeholder: "sk-ant-…",
    description: "Pay-as-you-go access to Claude with an Anthropic API key.",
  },
];

function ProviderConnections({ provider }: { provider: (typeof PROVIDERS)[number] }) {
  const [methods, setMethods] = useState<AuthMethod[]>([]);

  useEffect(() => {
    tauriChatApi.listAuthMethods(provider.id).then(setMethods, () => setMethods([]));
  }, [provider.id]);

  return (
    <>
      <div className="group-title flush">{provider.name}</div>
      {connectionCards(methods).map((method) =>
        method === "oauth" ? (
          provider.id === "google" ? (
            <GoogleOAuthCard key={method} />
          ) : (
            <OAuthCard key={method} />
          )
        ) : (
          <ApiKeyCard
            key={method}
            provider={provider.id}
            title={provider.title}
            placeholder={provider.placeholder}
            description={provider.description}
          />
        ),
      )}
    </>
  );
}

function ConnectionsTab() {
  return (
    <>
      <h2>Connections</h2>
      <p className="sub">API keys are stored in the system keychain, never in the chat database.</p>
      {PROVIDERS.filter((provider) => enabledProviders().includes(provider.key)).map((provider) => (
        <ProviderConnections key={provider.id} provider={provider} />
      ))}
      <div className="group-title flush">Local model</div>
      <LocalModelCard />
    </>
  );
}

export function SettingsPage() {
  const tab = useAppStore((state) => state.settingsTab);
  const setSettingsTab = useAppStore((state) => state.setSettingsTab);
  const leaving = useAppStore((state) => state.pendingLeave !== null);
  const answerLeave = useAppStore((state) => state.answerLeave);

  return (
    <>
      <div className="head">
        <h1>Settings</h1>
      </div>
      <div className="page">
        <div className="wrap">
          <SettingsTabs active={tab} onSelect={setSettingsTab} />
          {tab === "connections" && <ConnectionsTab />}
          {tab === "masking" && <MaskingTab />}
          {tab === "tools" && <ToolsTab />}
          {tab === "tags" && <TagsTab />}
          {tab === "appearance" && <AppearanceTab />}
        </div>
      </div>
      {leaving && (
        <ConfirmDialog
          title="Discard your changes?"
          text="The changes in this form are not saved."
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          onConfirm={() => answerLeave(true)}
          onCancel={() => answerLeave(false)}
        />
      )}
    </>
  );
}
