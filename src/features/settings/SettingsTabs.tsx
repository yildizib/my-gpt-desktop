import type { SettingsTab } from "../../store/app-store";

const TABS: ReadonlyArray<{ id: SettingsTab; label: string }> = [
  { id: "connections", label: "Connections" },
  { id: "ollama", label: "Ollama" },
  { id: "masking", label: "Masking" },
  { id: "tools", label: "Tools" },
  { id: "tags", label: "Tags" },
  { id: "vault", label: "Vault" },
  { id: "appearance", label: "Appearance" },
];

export function SettingsTabs({
  active,
  onSelect,
}: {
  active: SettingsTab;
  onSelect(tab: SettingsTab): void;
}) {
  return (
    <div className="tabs" role="tablist">
      {TABS.map((tab) => (
        <button
          type="button"
          role="tab"
          key={tab.id}
          aria-selected={tab.id === active}
          className={`tab ${tab.id === active ? "active" : ""}`}
          onClick={() => onSelect(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
