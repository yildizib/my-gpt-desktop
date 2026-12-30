import { useAppStore } from "../../store/use-app-store";
import { AppearanceTab } from "./AppearanceTab";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConnectionsTab } from "./ConnectionsTab";
import { MaskingTab } from "./MaskingTab";
import { OllamaTab } from "./OllamaTab";
import { SettingsTabs } from "./SettingsTabs";
import { TagsTab } from "./TagsTab";
import { VaultTab } from "./VaultTab";
import { ToolsTab } from "./ToolsTab";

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
          {tab === "ollama" && <OllamaTab />}
          {tab === "masking" && <MaskingTab />}
          {tab === "tools" && <ToolsTab />}
          {tab === "tags" && <TagsTab />}
          {tab === "vault" && <VaultTab />}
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
